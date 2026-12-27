const {
  uploadParticipantDocument,
  uploadParticipantDocumentsBatch,
  rollbackDriveUpload,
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

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const body = await readJsonBody(req);
    if (body && body.action === 'rollback') {
      const rb = await rollbackDriveUpload({
        fileIds: body.fileIds,
        folderId: body.folderId,
        isNewFolder: Boolean(body.isNewFolder)
      });
      return res.status(200).json(rb);
    }

    const uid = String(body.uid || '').trim().toUpperCase();
    const name = String(body.name || '').trim();
    const aadhaar = normalizeAadhaar(body.aadhaar);

    if (!uid || !name || aadhaar.length !== 12) {
      return res.status(400).json({
        ok: false,
        error: 'UID, participant name, and 12-digit Aadhaar number are required.'
      });
    }

    if (Array.isArray(body.documents)) {
      const batchResult = await uploadParticipantDocumentsBatch({
        uid,
        name,
        aadhaar,
        documents: body.documents
      });
      return res.status(200).json({
        ok: true,
        uid,
        batch: true,
        folderId: batchResult.folderId,
        folderName: batchResult.folderName,
        isNewFolder: Boolean(batchResult.isNewFolder),
        files: batchResult.files
      });
    }

    const docKey = String(body.docKey || '').trim();
    const result = await uploadParticipantDocument({
      uid,
      name,
      aadhaar,
      docKey,
      base64Data: body.base64Data,
      dataUrl: body.dataUrl,
      details: body.details
    });

    return res.status(200).json({
      ok: true,
      uid,
      docKey,
      folderId: result.folderId,
      folderName: result.folderName,
      fileId: result.fileId,
      fileName: result.fileName,
      mimeType: result.mimeType,
      sizeBytes: result.sizeBytes
    });
  } catch (err) {
    const msg = err && err.message ? err.message : 'Failed to upload document to Google Drive.';
    const status = /missing|must be|exceeds|invalid|required/i.test(msg) ? 400 : 500;
    return res.status(status).json({ ok: false, error: msg });
  }
};
