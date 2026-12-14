import sinon from "sinon";
import t from "tap";
import Client from "../src/index.ts";
import ClientMock, { SocketMock } from "../src/mock.ts";

async function capturePackets(bufferSize = 0) {
  const host = new URL("udp://127.0.0.1:8232");
  const customSocket = new SocketMock(host);
  const send = sinon.spy(customSocket, "send");
  const client = new Client({ host, bufferSize, customSocket });
  await client.connect();
  return { client, send };
}

t.test("keeps explicit zero counter values", async (t) => {
  const { client, send } = await capturePackets();
  client.counter("zero", 0);
  client.counter("default");
  await client.close();

  t.same(send.args, [["zero:0|c"], ["default:1|c"]]);
});

t.test(
  "accounts for UTF-8 bytes and separators when a batch fills",
  async (t) => {
    const second = "é:1|c\nb:1|c";
    const { client, send } = await capturePackets(Buffer.byteLength(second));

    client.counter("aa");
    client.counter("é");
    t.same(send.args, [["aa:1|c"]]);

    client.counter("b");
    t.same(send.args, [["aa:1|c"]], "both new metrics fit in the next packet");

    await client.close();
    t.same(send.args, [["aa:1|c"], [second]]);
  },
);

t.test(
  "queues an oversized first metric without sending an empty packet",
  async (t) => {
    const { client, send } = await capturePackets(1);
    client.counter("oversized");
    t.same(send.args, []);

    await client.close();
    t.same(send.args, [["oversized:1|c"]]);
  },
);

t.test("mock works", async (t) => {
  const host = new URL("udp://127.0.0.1:8232");
  const namespace = "ns1";
  const client = new ClientMock({ host, namespace });
  client.counter("some.metric", 1, 10);
  client.timing("some.metric", 100);
  client.gauge("some.metric", 100);
  client.set("some.metric", 100);
  t.strictSame(client.metrics, [
    "ns1.some.metric:1|c|@10",
    "ns1.some.metric:100|ms",
    "ns1.some.metric:100|g",
    "ns1.some.metric:100|s",
  ]);
});

t.test("mock clean works", async (t) => {
  const host = new URL("udp://127.0.0.1:8232");
  const namespace = "ns1";
  const client = new ClientMock({ host, namespace });

  client.gauge("some.metric", 100);
  client.set("some.metric", 100);
  t.strictSame(client.metrics, [
    "ns1.some.metric:100|g",
    "ns1.some.metric:100|s",
  ]);
  client.cleanMetrics();

  client.counter("some.metric", 1, 10);
  client.timing("some.metric", 100);
  t.strictSame(client.metrics, [
    "ns1.some.metric:1|c|@10",
    "ns1.some.metric:100|ms",
  ]);
});

t.test("mock close works", async (t) => {
  const host = new URL("udp://127.0.0.1:8232");
  const namespace = "ns1";
  const client = new ClientMock({ host, namespace });

  client.gauge("some.metric", 100);
  client.set("some.metric", 100);
  t.strictSame(client.metrics, [
    "ns1.some.metric:100|g",
    "ns1.some.metric:100|s",
  ]);
  client.close();

  client.counter("some.metric", 1, 10);
  client.timing("some.metric", 100);
  t.strictSame(client.metrics, [
    "ns1.some.metric:100|g",
    "ns1.some.metric:100|s",
  ]);
});

t.test("mock hasSent works", async (t) => {
  const host = new URL("udp://127.0.0.1:8232");
  const namespace = "ns1";
  const client = new ClientMock({ host, namespace });

  client.gauge("some.metric", 100);
  client.set("some.metric", 100);
  t.ok(client.hasSent("ns1.some.metric:100|g"));
  t.notOk(client.hasSent("ns1.some.metric:1020|g"));
  t.ok(client.hasSent(/ns1\.some\.metric:\d+\|g/));
  t.notOk(client.hasSent(/ns1\.some\.metric:\d+\|yt/));
});
