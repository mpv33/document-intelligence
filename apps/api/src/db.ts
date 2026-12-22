import { type Db, MongoClient } from 'mongodb';

export interface Mongo {
  client: MongoClient;
  db: Db;
}

export async function connectMongo(uri: string): Promise<Mongo> {
  if (!uri) {
    throw new Error('MONGO_URI (or DATABASE_URL) is required in apps/api/.env');
  }

  const client = new MongoClient(uri);
  await client.connect();
  return { client, db: client.db() };
}
