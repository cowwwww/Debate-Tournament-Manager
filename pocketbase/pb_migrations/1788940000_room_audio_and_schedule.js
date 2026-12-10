migrate((db) => {
  const dao = new Dao(db);
  dao.saveCollection(new Collection({ name: 'room_audio', type: 'base',
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    schema: [
      { name: 'file', type: 'file', required: true, options: { maxSelect: 1, maxSize: 50000000, mimeTypes: ['audio/wav', 'audio/x-wav', 'audio/mpeg', 'audio/mp4', 'audio/webm', 'video/webm', 'audio/ogg', 'audio/aiff', 'audio/x-m4a'], protected: false } },
      { name: 'text', type: 'text', options: { max: 2000 } },
      { name: 'seconds', type: 'number', options: { min: 0, max: 1800 } },
      { name: 'cacheKey', type: 'text', options: {} },
    ], indexes: ["CREATE UNIQUE INDEX idx_room_audio_cache ON room_audio (cacheKey) WHERE cacheKey != ''"],
  }));
  const timer = new Record(dao.findCollectionByNameOrId('timers'));
  timer.setId('ada2026voice001');
  timer.load({ name: 'ADA 2026 · 图示赛制（试音与自动播报）', description: '按提供赛制创建：20分钟备赛；2分钟立论；2分30秒质询及小结；对辩各3分钟；3分钟总结；4分钟数据检验。比赛房间支持赛前试音。',
    isPublic: true, type: 'countdown', backgroundColor: '#ffffff', textColor: '#000000',
    timerSteps: [
      { label: '辩题公布，备赛时间', duration: 1200 },
      { label: '正方立论陈词', duration: 120, speakerSide: 'A', speakerPosition: 1 },
      { label: '反方质询正方（单边计时）', duration: 150, speakerSide: 'B', speakerPosition: 2 },
      { label: '反方立论陈词', duration: 120, speakerSide: 'B', speakerPosition: 1 },
      { label: '正方质询反方（单边计时）', duration: 150, speakerSide: 'A', speakerPosition: 2 },
      { label: '反方质询小结', duration: 150, speakerSide: 'B', speakerPosition: 3 },
      { label: '正方质询小结', duration: 150, speakerSide: 'A', speakerPosition: 3 },
      { label: '对辩环节', duration: 180, isDualTimer: true },
      { label: '反方总结陈词', duration: 180, speakerSide: 'B', speakerPosition: 4 },
      { label: '正方总结陈词', duration: 180, speakerSide: 'A', speakerPosition: 4 },
      { label: '数据检验环节（如有）', duration: 240, optional: true },
    ], duration: 3000,
  });
  dao.saveRecord(timer);
});
