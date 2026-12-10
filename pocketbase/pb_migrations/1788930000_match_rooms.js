migrate((db) => {
  const dao = new Dao(db);
  const collection = new Collection({ name: 'match_rooms', type: 'base',
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    schema: [
      { name: 'matchId', type: 'text', required: true, options: {} },
      { name: 'data', type: 'json', required: true, options: { maxSize: 2000000 } },
    ], indexes: ['CREATE UNIQUE INDEX idx_match_rooms_match ON match_rooms (matchId)'],
  });
  dao.saveCollection(collection);
});
