migrate(db => {
  const dao = new Dao(db);
  dao.saveCollection(new Collection({ name: 'judge_notebooks', type: 'base', listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    schema: [
      { name: 'matchId', type: 'text', required: true, options: {} },
      { name: 'judgeKey', type: 'text', required: true, options: {} },
      { name: 'data', type: 'json', required: true, options: { maxSize: 10000000 } },
    ], indexes: ['CREATE UNIQUE INDEX idx_judge_notebook_owner ON judge_notebooks (matchId, judgeKey)'] }));
});
