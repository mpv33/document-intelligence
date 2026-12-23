import type { Collection, Db } from 'mongodb';
import type { AgentWorkflowRun } from 'shared-types';
import type { AgentRunRepository } from './agent.repository';

interface StoredAgentRun extends AgentWorkflowRun {
  _id: string;
}

function stripMongoId(doc: StoredAgentRun): AgentWorkflowRun {
  const { _id: _ignored, ...rest } = doc;
  return rest;
}

export class MongoAgentRunRepository implements AgentRunRepository {
  private readonly collection: Collection<StoredAgentRun>;

  constructor(db: Db) {
    this.collection = db.collection<StoredAgentRun>('agent_runs');
  }

  async ensureIndexes(): Promise<void> {
    await this.collection.createIndex({ documentId: 1, createdAt: -1 });
    await this.collection.createIndex({ createdAt: -1 });
  }

  async create(run: AgentWorkflowRun): Promise<void> {
    await this.collection.insertOne({ ...run, _id: run.id });
  }

  async save(run: AgentWorkflowRun): Promise<void> {
    await this.collection.replaceOne({ _id: run.id }, { ...run }, { upsert: true });
  }

  async findById(id: string): Promise<AgentWorkflowRun | undefined> {
    const doc = await this.collection.findOne({ _id: id });
    return doc ? stripMongoId(doc) : undefined;
  }

  async list(documentId?: string): Promise<AgentWorkflowRun[]> {
    const filter = documentId ? { documentId } : {};
    const docs = await this.collection.find(filter).sort({ createdAt: -1 }).toArray();
    return docs.map(stripMongoId);
  }
}

export class InMemoryAgentRunRepository implements AgentRunRepository {
  private readonly runs = new Map<string, AgentWorkflowRun>();

  async create(run: AgentWorkflowRun): Promise<void> {
    this.runs.set(run.id, structuredClone(run));
  }

  async save(run: AgentWorkflowRun): Promise<void> {
    this.runs.set(run.id, structuredClone(run));
  }

  async findById(id: string): Promise<AgentWorkflowRun | undefined> {
    const run = this.runs.get(id);
    return run ? structuredClone(run) : undefined;
  }

  async list(documentId?: string): Promise<AgentWorkflowRun[]> {
    return [...this.runs.values()]
      .filter((r) => !documentId || r.documentId === documentId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => structuredClone(r));
  }
}
