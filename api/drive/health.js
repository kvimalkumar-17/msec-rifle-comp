const { getAccessToken, resolveParticipantsParentFolderId } = require('../../lib/drive-client');

module.exports = async (req, res) => {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const configured = Boolean(
    process.env.GOOGLE_CLIENT_ID &&
    process.env.GOOGLE_CLIENT_SECRET &&
    process.env.GOOGLE_REFRESH_TOKEN
  );

  if (!configured) {
    return res.status(503).json({
      ok: false,
      driveConnected: false,
      error: 'Google Drive OAuth environment variables are not set on Vercel.'
    });
  }

  try {
    await getAccessToken();
    const participantsFolderId = await resolveParticipantsParentFolderId();
    return res.status(200).json({
      ok: true,
      driveConnected: true,
      participantsFolderReady: Boolean(participantsFolderId)
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      driveConnected: false,
      error: err && err.message ? err.message : 'Google Drive connection check failed.'
    });
  }
};
