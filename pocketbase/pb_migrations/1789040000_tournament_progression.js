migrate((db) => {
  const dao = new Dao(db);
  for (const [name, fields] of Object.entries({
    matches: { bracketType: 'text', bracketPosition: 'number', resultSource: 'text' },
    judges: { tournamentId: 'text' },
  })) {
    const collection = dao.findCollectionByNameOrId(name);
    for (const [field, type] of Object.entries(fields)) {
      if (!collection.schema.getFieldByName(field)) collection.schema.addField(new SchemaField({ name: field, type }));
    }
    dao.saveCollection(collection);
  }
  // These writes are performed by administrators or authenticated room routes.
  for (const name of ['matches', 'judge_scores', 'judge_assignments']) {
    const collection = dao.findCollectionByNameOrId(name);
    collection.createRule = null;
    collection.updateRule = null;
    collection.deleteRule = null;
    dao.saveCollection(collection);
  }
});
