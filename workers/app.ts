export { TaskAgentDO } from "./do/TaskAgentDO";

// Minimal scaffold entry; replaced by the Hono app in Task B6.
export default {
  fetch(): Response {
    return new Response("TaskLoop", { status: 200 });
  },
};
