import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

/** A throwaway Postgres in memory, for tests and for trying the app on this computer. */
export async function startLocalDb(port: number): Promise<{ url: string; stop(): Promise<void> }> {
  const db = await PGlite.create();
  finishOneRequestAtATime(db);
  const server = new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 50 });
  await server.start();
  return {
    url: `postgres://postgres:postgres@127.0.0.1:${port}/postgres`,
    async stop() {
      await server.stop();
      await db.close();
    },
  };
}

/**
 * PGlite has one session that all connections share, and a query arrives as several messages. This keeps another
 * connection from getting in between them. The socket server already waits like this during a transaction.
 */
function finishOneRequestAtATime(db: PGlite) {
  const run = db.execProtocolRawStream.bind(db);
  const inTransaction = db.isInTransaction.bind(db);
  let halfway = false;
  db.execProtocolRawStream = (message, options) => {
    // Parse, Bind, Describe, Execute, Close and Flush are followed by more. Sync ends the request.
    halfway = "PBDECH".includes(String.fromCharCode(message[0]));
    return run(message, options);
  };
  db.isInTransaction = () => halfway || inTransaction();
}
