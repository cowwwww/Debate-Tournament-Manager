migrate((db) => {
  const dao = new Dao(db);
  const collection = new Collection({ name: 'result_archives', type: 'base', listRule: '', viewRule: '', createRule: null, updateRule: null, deleteRule: null,
    schema: [
      { name: 'title', type: 'text', required: true, options: { max: 200 } },
      { name: 'year', type: 'text', required: true, options: { pattern: '^\\d{4}$' } },
      { name: 'link', type: 'text', options: { max: 2000, pattern: '^(https?://|/)[^\\s]*$' } },
      { name: 'file', type: 'file', options: { maxSelect: 1, maxSize: 50000000, mimeTypes: ['application/pdf'], protected: false } },
    ] });
  dao.saveCollection(collection);
  [['ADA全国线上辩论赛','2025','2025winter.pdf'],['ADA夏季个人赛实时信息','2025','2025summer.pdf'],['ADA全国赛-甲级','2024','2024winter1.pdf'],['ADA全国赛-乙级','2024','2024winter2.pdf'],['ADA夏季线上辩论赛','2024','2024summer.pdf']].forEach(([title,year,file]) => {
    const record = new Record(collection); record.load({ title, year, link: '/arcx/' + file }); dao.saveRecord(record);
  });
});
