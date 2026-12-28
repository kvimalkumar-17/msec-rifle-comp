const {
  buildParticipantFolderName,
  getAccessToken,
  findParticipantFolder,
  findDocumentInFolder,
  listAllParticipantFolderFiles,
  listAllParticipantsDriveItems,
  trashDriveItem,
  setParticipantFoldersTrashedByUid,
  fetchDriveFileBytes,
  verifyAdminWithSupabase,
  verifyApprovedCardPhotoAccess,
  verifyReceiptPhotoAccess,
  verifyReleasedWinnerPhotoAccess,
  normalizeAadhaar
} = require('../../lib/drive-client');

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

function safeDownloadFilename(name, fallback) {
  return String(name || fallback || 'document')
    .replace(/["\\\r\n/]+/g, '_')
    .trim() || 'document';
}

module.exports = async (req, res) => {
  try {
    if (req.method === 'GET') {
      const url = new URL(req.url, 'http://localhost');
      const mode = url.searchParams.get('mode') || '';
      const uid = String(url.searchParams.get('uid') || '').trim().toUpperCase();
      const aadhaar = normalizeAadhaar(url.searchParams.get('aadhaar') || '');

      if (mode === 'winner_photo') {
        const verifiedWinner = await verifyReleasedWinnerPhotoAccess(uid);
        if (!verifiedWinner) {
          return res.status(403).json({ ok: false, error: 'Winner photo is not released or not found.' });
        }
        const { folder } = await findParticipantFolder({
          aadhaar: '',
          uid: verifiedWinner.uid,
          folderName: '',
          allowAadhaarFallback: false
        });
        if (!folder) {
          return res.status(404).json({ ok: false, error: 'Winner Drive folder not found.' });
        }
        const fileMeta = await findDocumentInFolder(folder.id, 'photo');
        if (!fileMeta) {
          return res.status(404).json({ ok: false, error: 'Winner photo not found in Google Drive.' });
        }
        const bytes = await fetchDriveFileBytes(fileMeta.id);
        res.setHeader('Content-Type', fileMeta.mimeType || 'image/jpeg');
        res.setHeader('Content-Disposition', `inline; filename="${safeDownloadFilename(fileMeta.name, 'Winner_Photo.jpg')}"`);
        res.setHeader('Cache-Control', 'public, max-age=300');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.status(200).send(bytes);
      }

      if (mode !== 'card_photo' && mode !== 'receipt_photo') {
        return res.status(403).json({ ok: false, error: 'Direct public document download is not permitted.' });
      }

      const verified = mode === 'receipt_photo'
        ? await verifyReceiptPhotoAccess(uid, aadhaar)
        : await verifyApprovedCardPhotoAccess(uid, aadhaar);
      if (!verified) {
        return res.status(403).json({ ok: false, error: 'Participant photo is not approved or not found.' });
      }

      const folderName = buildParticipantFolderName(verified.name, verified.aadhaar, verified.uid);
      const { folder } = await findParticipantFolder({
        aadhaar: verified.aadhaar,
        uid: verified.uid,
        folderName,
        allowAadhaarFallback: true
      });
      if (!folder) {
        return res.status(404).json({ ok: false, error: 'Participant Drive folder not found.' });
      }

      const fileMeta = await findDocumentInFolder(folder.id, 'photo');
      if (!fileMeta) {
        return res.status(404).json({ ok: false, error: 'Approved photo not found in Google Drive.' });
      }

      const bytes = await fetchDriveFileBytes(fileMeta.id);
      res.setHeader('Content-Type', fileMeta.mimeType || 'image/jpeg');
      res.setHeader('Content-Disposition', `inline; filename="${safeDownloadFilename(fileMeta.name, 'Passport_Photo.jpg')}"`);
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.status(200).send(bytes);
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ ok: false, error: 'Method not allowed' });
    }

    const body = await readJsonBody(req);
    const adminId = String(body.adminId || '').trim();
    const adminPassword = String(body.adminPassword || '');
    const action = String(body.action || '').trim();

    if (['audit_folders', 'inspect_folder', 'trash_orphan_folder', 'trash_participant_folder', 'trash_all_participant_folders', 'restore_trashed_folders', 'download_by_id'].includes(action)) {
      const [isAdmin] = await Promise.all([
        verifyAdminWithSupabase(adminId, adminPassword),
        getAccessToken().catch(() => null)
      ]);
      if (!isAdmin) {
        return res.status(401).json({ ok: false, error: 'Unauthorized: Invalid Admin session.' });
      }
      if (action === 'audit_folders') {
        const { parentId, items } = await listAllParticipantsDriveItems();
        return res.status(200).json({
          ok: true,
          parentId,
          driveCount: items.length,
          items: items.map((f) => ({
            id: f.id,
            name: f.name,
            isFolder: f.mimeType === 'application/vnd.google-apps.folder',
            createdTime: f.createdTime || '',
            uid: (f.appProperties && f.appProperties.uid) ? String(f.appProperties.uid).toUpperCase() : '',
            aadhaar: (f.appProperties && f.appProperties.aadhaar) ? normalizeAadhaar(f.appProperties.aadhaar) : ''
          }))
        });
      }
      if (action === 'inspect_folder') {
        const folderId = String(body.folderId || '').trim();
        if (!folderId) return res.status(400).json({ ok: false, error: 'folderId is required.' });
        const files = await listAllParticipantFolderFiles(folderId);
        return res.status(200).json({
          ok: true,
          folderId,
          files: files.map((f) => ({
            id: f.id,
            name: f.name,
            mimeType: f.mimeType || '',
            sizeBytes: Number(f.size || 0),
            createdTime: f.createdTime || '',
            docKey: (f.appProperties && f.appProperties.docKey) || ''
          }))
        });
      }
      if (action === 'download_by_id') {
        const fileId = String(body.fileId || '').trim();
        if (!fileId) return res.status(400).json({ ok: false, error: 'fileId is required.' });
        const bytes = await fetchDriveFileBytes(fileId);
        const safeName = safeDownloadFilename(body.fileName, 'drive-file');
        res.setHeader('Content-Type', String(body.mimeType || 'application/octet-stream'));
        res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
        res.setHeader('Cache-Control', 'private, no-store');
        return res.status(200).send(bytes);
      }
      if (action === 'trash_orphan_folder') {
        const folderId = String(body.folderId || '').trim();
        if (!folderId) return res.status(400).json({ ok: false, error: 'folderId is required.' });
        const { items } = await listAllParticipantsDriveItems();
        const owned = items.find((f) => f && f.id === folderId);
        if (!owned) return res.status(404).json({ ok: false, error: 'Target folder not found in PARTICIPANTS.' });
        await trashDriveItem(folderId, true);
        return res.status(200).json({ ok: true, trashedId: folderId });
      }
      if (action === 'trash_participant_folder') {
        const uidList = Array.isArray(body.uids)
          ? body.uids.map((u) => String(u || '').trim().toUpperCase()).filter(Boolean)
          : (body.uid ? [String(body.uid).trim().toUpperCase()] : []);
        const out = await setParticipantFoldersTrashedByUid({ uids: uidList, trashed: true, trashAllInParent: false });
        return res.status(200).json(out);
      }
      if (action === 'trash_all_participant_folders') {
        const out = await setParticipantFoldersTrashedByUid({ uids: [], trashed: true, trashAllInParent: true });
        return res.status(200).json(out);
      }
      if (action === 'restore_trashed_folders') {
        const targetUids = Array.isArray(body.uids) ? body.uids : [];
        const out = await setParticipantFoldersTrashedByUid({ uids: targetUids, trashed: false, trashAllInParent: targetUids.length === 0 });
        return res.status(200).json(out);
      }
    }

    const uid = String(body.uid || '').trim().toUpperCase();
    const name = String(body.name || '').trim();
    const aadhaar = normalizeAadhaar(body.aadhaar);
    const docKey = String(body.docKey || '').trim();
    const download = Boolean(body.download);
    const proofIndex = typeof body.proofIndex === 'number' ? body.proofIndex : undefined;

    if (!['photo', 'aadhar', 'birthCert', 'details', 'paymentProof', 'receipt'].includes(docKey)) {
      return res.status(400).json({ ok: false, error: 'Invalid document key.' });
    }

    // Overlap Supabase admin auth check with Google OAuth token warm-up on cold starts
    const [isAdmin] = await Promise.all([
      verifyAdminWithSupabase(adminId, adminPassword),
      getAccessToken().catch(() => null)
    ]);
    if (!isAdmin) {
      return res.status(401).json({ ok: false, error: 'Unauthorized: Invalid Admin session.' });
    }

    const folderName = buildParticipantFolderName(name, aadhaar, uid);
    const { folder } = await findParticipantFolder({ aadhaar, uid, folderName, allowAadhaarFallback: true });
    if (!folder) {
      return res.status(404).json({ ok: false, error: 'No Google Drive folder found for this participant.' });
    }

    const fileMeta = await findDocumentInFolder(folder.id, docKey, proofIndex);
    if (!fileMeta) {
      return res.status(404).json({ ok: false, error: 'Document not uploaded to Google Drive yet.' });
    }

    const bytes = await fetchDriveFileBytes(fileMeta.id);
    const safeName = safeDownloadFilename(fileMeta.name, `${uid}-${docKey}`);
    res.setHeader('Content-Type', fileMeta.mimeType || 'application/octet-stream');
    res.setHeader('X-Drive-File-Name', safeName);
    if (typeof fileMeta.proofCount === 'number') {
      res.setHeader('X-Drive-Proof-Count', String(fileMeta.proofCount));
      res.setHeader('X-Drive-Proof-Index', String(fileMeta.proofIndex || 0));
    }
    res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(bytes);
  } catch (err) {
    return res.status(err.status === 404 ? 404 : 500).json({
      ok: false,
      error: err && err.message ? err.message : 'Unable to fetch document from Google Drive.'
    });
  }
};
