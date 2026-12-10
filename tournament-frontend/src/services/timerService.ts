import pb from './pocketbase';

export interface TimerProject {
  id: string;
  name: string;
  description: string;
  type: 'countdown' | 'stopwatch';
  duration?: number; // in seconds for countdown
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export const getTimerProjects = async (): Promise<TimerProject[]> => {
  try {
    const records = await pb.collection('timers').getFullList();

    return records.map(record => ({
      id: record.id,
      name: record.name || '',
      description: record.description || '',
      type: (record.type as TimerProject['type']) || 'stopwatch',
      duration: typeof record.duration === 'number' ? record.duration : 0,
      createdBy: record.createdBy || '',
      createdAt: record.created || '',
      updatedAt: record.updated || '',
    }));
  } catch (error) {
    console.error('Error fetching timer projects:', error);
    throw error;
  }
};

export const getTimerProjectById = async (id: string): Promise<TimerProject | null> => {
  try {
    const record = await pb.collection('timers').getOne(id);

    return {
      id: record.id,
      name: record.name || '',
      description: record.description || '',
      type: (record.type as TimerProject['type']) || 'stopwatch',
      duration: typeof record.duration === 'number' ? record.duration : 0,
      createdBy: record.createdBy || '',
      createdAt: record.created || '',
      updatedAt: record.updated || '',
    };
  } catch (error) {
    console.error('Error fetching timer project by ID:', error);
    return null;
  }
};

export const createTimerProject = async (project: Omit<TimerProject, 'id' | 'createdAt' | 'updatedAt'>): Promise<TimerProject> => {
  try {
    const record = await pb.collection('timers').create(project);

    return {
      ...project,
      id: record.id,
      createdAt: record.created,
      updatedAt: record.updated,
    };
  } catch (error: unknown) {
    console.error('Error creating timer project:', error);
    throw new Error(error instanceof Error ? error.message : 'Failed to create timer project');
  }
};

export const updateTimerProject = async (id: string, project: Partial<TimerProject>): Promise<void> => {
  try {
    await pb.collection('timers').update(id, project);
  } catch (error) {
    console.error('Error updating timer project:', error);
    throw new Error('Failed to update timer project');
  }
};

export const deleteTimerProject = async (id: string): Promise<void> => {
  try {
    await pb.collection('timers').delete(id);
  } catch (error) {
    console.error('Error deleting timer project:', error);
    throw new Error('Failed to delete timer project');
  }
};

