routerAdd('POST', '/api/room-audio/tts', (c) => {
  const text = String($apis.requestInfo(c).data.text || '').trim();
  if (!text || text.length > 500) throw new BadRequestError('请输入 1–500 字的播报文字');
  const voice = String($apis.requestInfo(c).data.voice || 'system');
  if (!['system', 'xiaoxiao', 'yunxi', 'xiaoyi'].includes(voice)) throw new BadRequestError('不支持的音色');
  const speech = require(`${__hooks}/lib/speech.js`);
  const clip = $apis.requestInfo(c).data.allowFallback === true ? speech.generateWithFallback(text, voice) : speech.generate(text, voice);
  c.response().header().set('Cache-Control', 'no-store');
  return c.json(200, clip);
}, $apis.requireAdminAuth());
