let savedUser = null;

async function createUser() {
  await new Promise(resolve => setTimeout(resolve, 8));
  savedUser = { id: 42, email: "ada@example.com" };
}

async function sendNotification() {
  await new Promise(resolve => setTimeout(resolve, 20));
  if (!savedUser) throw new Error("notification ran before user was persisted");
  return `sent:${savedUser.email}`;
}

const results = await Promise.allSettled([
  createUser(),
  sendNotification()
]);

const failed = results.find(result => result.status === "rejected");

if (failed) {
  console.error(failed.reason instanceof Error ? failed.reason.message : String(failed.reason));
  process.exitCode = 1;
} else {
  console.log("demo passed");
}
