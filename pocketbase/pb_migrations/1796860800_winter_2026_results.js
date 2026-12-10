migrate((db) => {
  const dao = new Dao(db);
  const collection = dao.findCollectionByNameOrId('result_archives');
  const record = new Record(collection);
  record.load({
    title: 'ADA 全国辩论赛 · 2026 寒假赛程与赛果',
    year: '2026',
    link: '/arcx/2026winter.pdf',
  });
  dao.saveRecord(record);
});
