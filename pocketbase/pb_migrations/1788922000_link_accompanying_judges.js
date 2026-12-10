migrate((db) => {
  const dao = new Dao(db);
  for (const [name, field] of [["judges", "sourceMemberId"], ["team_members", "registrationJudgeSource"]]) {
    const collection = dao.findCollectionByNameOrId(name);
    collection.schema.addField(new SchemaField({ name: field, type: "text", options: {} }));
    collection.indexes.push(`CREATE UNIQUE INDEX idx_${name}_${field} ON ${name} (${field}) WHERE ${field} != ''`);
    dao.saveCollection(collection);
  }
});
