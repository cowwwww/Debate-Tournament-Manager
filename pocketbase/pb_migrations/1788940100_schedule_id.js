migrate((db) => {
  // Correct the early local seed ID before it is selected in room setup.
  db.newQuery("UPDATE timers SET id = 'ada2026voice001' WHERE id = 'ada2026voice001x' AND NOT EXISTS (SELECT 1 FROM timers WHERE id = 'ada2026voice001')").execute();
});
