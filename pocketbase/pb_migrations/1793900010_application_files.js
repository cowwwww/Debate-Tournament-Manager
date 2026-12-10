migrate(db => {
  new Dao(db).saveCollection(new Collection({ name: 'application_files', type: 'base',
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    schema: [
      { name: 'registrationId', type: 'text', required: true },
      { name: 'label', type: 'text', required: true },
      { name: 'filename', type: 'text', required: true },
      { name: 'content', type: 'json', required: true, options: { maxSize: 2800000 } },
    ], indexes: ['CREATE INDEX idx_application_files_registration ON application_files (registrationId)'] }));
});
