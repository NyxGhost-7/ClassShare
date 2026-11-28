
import Redis from "ioredis";

const globalForRedis = globalThis;

export const redis =
  globalForRedis.dropRedis ||
  (process.env.REDIS_URL
    ? new Redis(process.env.REDIS_URL, {
        maxRetriesPerRequest: null,
        retryStrategy: (times) =>
          Math.min(times * 250, 5000)
      })
    : null);

if (redis) {
  globalForRedis.dropRedis = redis;

  redis.on("error", (error) => {
    console.error("[DROP REDIS]", error.message);
  });
}
