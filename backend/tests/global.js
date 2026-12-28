import mongoose from 'mongoose';

// Removes only the databases the tests created.
export async function teardown() {
  const connection = await mongoose.createConnection(process.env.TEST_MONGO_URL ?? 'mongodb://127.0.0.1:27017').asPromise();
  const { databases } = await connection.listDatabases();
  await Promise.all(databases.filter((d) => /^neocity_test_\d+$/.test(d.name)).map((d) => connection.useDb(d.name).dropDatabase()));
  await connection.close();
}
