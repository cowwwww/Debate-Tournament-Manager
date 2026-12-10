migrate(db => {
  const dao = new Dao(db);
  const judges = dao.findCollectionByNameOrId('judges');
  judges.listRule = null;
  judges.viewRule = null;
  dao.saveCollection(judges);
  // PocketBase 0.22 treats zero as an empty required number (3:0 is valid).
  const scores = dao.findCollectionByNameOrId('judge_scores');
  for (const field of ['sideAScore', 'sideBScore']) scores.schema.getFieldByName(field).required = false;
  dao.saveCollection(scores);
  const matches = dao.findCollectionByNameOrId('matches');
  matches.schema.addField(new SchemaField({ name: 'rulingReason', type: 'text' }));
  dao.saveCollection(matches);
});
