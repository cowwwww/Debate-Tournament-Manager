import pb from './pocketbase';
import type { RecordModel } from 'pocketbase';

export type Resource = {
  id: string;
  title: string;
  description: string;
  category: string;
  topic?: string;
  file?: string;
  fileUrl?: string;
  fileType?: string;
  fileSize?: number;
  author?: string;
  createdAt: string;
  updatedAt: string;
};

const mapRecord = (record: RecordModel): Resource => ({
  id: record.id,
  title: record.title || record.file || '未命名资源',
  description: record.description || '',
  category: record.category || '',
  topic: record.topic,
  file: record.file,
  fileUrl: record.file ? pb.files.getUrl(record, record.file) : record.fileUrl || '',
  fileType: record.fileType,
  fileSize: record.fileSize,
  author: record.author,
  createdAt: record.created || '',
  updatedAt: record.updated || '',
});

export const listResources = async (): Promise<Resource[]> => {
  return (await pb.collection('resources').getFullList()).map(mapRecord);
};

export const createResource = async (input: {
  title: string;
  description: string;
  category: string;
  topic?: string;
  file?: File | null;
}): Promise<Resource> => {
  const fd = new FormData();
  fd.append('title', input.title);
  fd.append('description', input.description);
  fd.append('category', input.category);
  if (input.topic) fd.append('topic', input.topic);
  if (input.file) fd.append('file', input.file);

  const record = await pb.collection('resources').create(fd);
  return mapRecord(record);
};
