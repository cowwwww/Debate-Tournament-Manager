migrate((db) => {
  const dao = new Dao(db);
  // Public pages remain readable; content management requires an administrator.
  for (const name of ['tournaments', 'form_configs', 'circuits', 'circuit_matches', 'topics', 'resources', 'judges', 'ratings']) {
    const collection = dao.findCollectionByNameOrId(name);
    collection.createRule = null;
    collection.updateRule = null;
    collection.deleteRule = null;
    dao.saveCollection(collection);
  }
  // Applicants can submit, but only administrators can read or modify submissions.
  for (const name of ['registrations', 'team_members']) {
    const collection = dao.findCollectionByNameOrId(name);
    collection.listRule = null;
    collection.viewRule = null;
    collection.updateRule = null;
    collection.deleteRule = null;
    collection.createRule = name === 'registrations'
      ? '@request.data.status = "pending" && @request.data.paymentStatus = "pending"'
      : '';
    dao.saveCollection(collection);
  }
});
