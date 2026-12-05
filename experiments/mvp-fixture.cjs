const { once } = require('node:events');

const types = [
  'session.connect', 'client.version',
  ...Array(5).fill('login.failed'),
  'login.success', 'command.input', 'session.closed',
];

async function main() {
  const count = Number(process.argv[2] ?? 10);
  if (![10, 1000, 10000].includes(count)) throw new Error('Use 10, 1000 or 10000 events.');
  const origin = Date.now() - ((count / types.length - 1) * 120_000) - 15_000;
  for (let i = 0; i < count; i++) {
    const session = Math.floor(i / types.length);
    const index = i % types.length;
    const event = {
      eventid: 'cowrie.' + types[index],
      timestamp: new Date(origin + session * 120_000 + index * 1000),
      session: (session + 1).toString(16).padStart(12, '0'),
      src_ip: '192.0.2.' + (1 + session % 200),
      src_port: 40000 + session,
      dst_port: 2222,
      protocol: 'ssh',
    };
    if (!process.stdout.write(JSON.stringify(event) + '\n')) await once(process.stdout, 'drain');
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
