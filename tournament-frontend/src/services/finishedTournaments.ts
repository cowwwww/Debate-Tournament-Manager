import pb from './pocketbase';
export type FinishedTournament = { id: string; title: string; year: string; link: string; file?: string };
export async function getFinishedTournaments(): Promise<FinishedTournament[]> {
  const records = await pb.collection('result_archives').getFullList({ sort: '-year,-created' });
  return records.map(record => ({ id: record.id, title: record.title, year: record.year, file: record.file,
    link: record.file ? pb.files.getURL(record, record.file) : record.link }));
}
