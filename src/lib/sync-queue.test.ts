import assert from "node:assert/strict";
import test from "node:test";
import {
  dropWaitingByKey,
  enqueueRequest,
  loadQueue,
  removeRequest,
  saveQueue,
  syncQueueStorageKey,
  type QueuedRequest,
  type StorageLike,
} from "./sync-queue";

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

function request(id: string, overrides: Partial<QueuedRequest> = {}): QueuedRequest {
  return { id, groupId: "g1", url: "/api/players", method: "POST", body: "{}", ...overrides };
}

test("queue round-trips through storage and clears when empty", () => {
  const storage = memoryStorage();
  const key = syncQueueStorageKey("user-1");
  const queue = [request("a"), request("b", { method: "PATCH", coalesceKey: "player:1" })];

  assert.equal(saveQueue(storage, key, queue), true);
  assert.deepEqual(loadQueue(storage, key), queue);

  saveQueue(storage, key, []);
  assert.equal(storage.data.has(key), false);
  assert.deepEqual(loadQueue(storage, key), []);
});

test("loadQueue ignores corrupt storage and malformed or non-API entries", () => {
  const storage = memoryStorage();
  const key = syncQueueStorageKey("user-1");

  storage.setItem(key, "{not json");
  assert.deepEqual(loadQueue(storage, key), []);

  storage.setItem(key, JSON.stringify({ not: "an array" }));
  assert.deepEqual(loadQueue(storage, key), []);

  storage.setItem(key, JSON.stringify([
    request("ok"),
    { id: "missing-fields" },
    request("offsite", { url: "https://evil.example/api/players" }),
    request("badmethod", { method: "GET" as never }),
  ]));
  assert.deepEqual(loadQueue(storage, key).map((item) => item.id), ["ok"]);
});

test("saveQueue reports failure instead of throwing when storage is full", () => {
  const full: StorageLike = {
    getItem: () => null,
    setItem: () => { throw new Error("QuotaExceededError"); },
    removeItem: () => undefined,
  };
  assert.equal(saveQueue(full, "k", [request("a")]), false);
});

test("requests keep FIFO order", () => {
  let queue: QueuedRequest[] = [];
  queue = enqueueRequest(queue, request("a"), null);
  queue = enqueueRequest(queue, request("b"), null);
  queue = enqueueRequest(queue, request("c"), null);
  assert.deepEqual(queue.map((item) => item.id), ["a", "b", "c"]);
  assert.deepEqual(removeRequest(queue, "b").map((item) => item.id), ["a", "c"]);
});

test("a waiting request with the same coalesce key is replaced in place", () => {
  let queue: QueuedRequest[] = [];
  queue = enqueueRequest(queue, request("a", { coalesceKey: "session:1", body: '{"v":1}' }), null);
  queue = enqueueRequest(queue, request("b"), null);
  queue = enqueueRequest(queue, request("c", { coalesceKey: "session:1", body: '{"v":2}' }), null);

  assert.equal(queue.length, 2);
  assert.equal(queue[0].id, "a");
  assert.equal(queue[0].body, '{"v":2}');
  assert.equal(queue[1].id, "b");
});

test("an in-flight request is never replaced, the newer one queues after it", () => {
  let queue: QueuedRequest[] = [request("a", { coalesceKey: "session:1", body: '{"v":1}' })];
  queue = enqueueRequest(queue, request("b", { coalesceKey: "session:1", body: '{"v":2}' }), "a");

  assert.deepEqual(queue.map((item) => item.id), ["a", "b"]);
  assert.equal(queue[0].body, '{"v":1}');
});

test("dropWaitingByKey removes superseded waiting requests but never the in-flight one", () => {
  const queue = [
    request("a", { coalesceKey: "session:1" }),
    request("b", { coalesceKey: "session:1" }),
    request("c", { coalesceKey: "session:2" }),
    request("d"),
  ];
  assert.deepEqual(dropWaitingByKey(queue, "session:1", null).map((item) => item.id), ["c", "d"]);
  assert.deepEqual(dropWaitingByKey(queue, "session:1", "a").map((item) => item.id), ["a", "c", "d"]);
});
