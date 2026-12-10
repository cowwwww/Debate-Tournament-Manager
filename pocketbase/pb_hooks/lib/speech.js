function generate(text, voice) {
  const dao = $app.dao(), cacheKey = $security.sha256(`mandarin-v3:${voice}:${text}`);
  const cached = dao.findRecordsByFilter('room_audio', 'cacheKey = {:key}', '', 1, 0, { key: cacheKey });
  let record = cached[0];
  if (!record) {
    let generated;
    try {
      generated = JSON.parse(String.fromCharCode(...$os.cmd('python3', `${__hooks}/../../scripts/synthesize_speech.py`, text, voice).output()));
      record = new Record(dao.findCollectionByNameOrId('room_audio'));
      const form = new RecordUpsertForm($app, record);
      form.loadData({ text, seconds: generated.seconds, cacheKey });
      form.addFiles('file', $filesystem.fileFromPath(generated.path));
      try { form.submit(); }
      catch (error) {
        const raced = dao.findRecordsByFilter('room_audio', 'cacheKey = {:key}', '', 1, 0, { key: cacheKey });
        if (!raced.length) throw error;
        record = raced[0];
      }
    } catch { throw new BadRequestError('语音生成失败：在线音色需要联网，请重试或选择离线系统语音／现场录音'); }
    finally { if (generated?.path) $os.remove(generated.path); }
  }
  return { url: `/api/files/${record.collection().id}/${record.id}/${record.getString('file')}`, seconds: record.getFloat('seconds'), text, voice, source: 'tts' };
}
function generateWithFallback(text, voice) {
  try { return generate(text, voice); }
  catch (error) {
    if (voice === 'system') throw error;
    return generate(text, 'system');
  }
}
module.exports = { generate, generateWithFallback };
