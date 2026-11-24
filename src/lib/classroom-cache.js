
import redis from "@/lib/redis";
import Classroom from "@/models/Classroom";
import { connectDB } from "@/lib/mongodb";

export const CACHE_KEY = "public:classrooms";
export const CACHE_TTL = 60;

// 1. Fetch classrooms from MongoDB
export async function fetchPublicClassroomsFromDB() {
  await connectDB();

  return Classroom.find({ privacy: "public" })
    .populate("host", "name image")
    .sort({ createdAt: -1 })
    .lean();
}

// 2. Serialize classroom data
export function serializeClassroom(classroom) {
  const host = classroom.host;

  return {
    _id: String(classroom._id),
    name: classroom.name,
    description: classroom.description || "",
    privacy: classroom.privacy,
    code: classroom.code ?? null,

    members: (classroom.members || []).map((id) =>
      String(id)
    ),

    host: host
      ? {
          _id: String(host._id ?? host),
          name: host.name ?? null,
          image: host.image ?? null,
        }
      : null,

    createdAt: classroom.createdAt,
    updatedAt: classroom.updatedAt,
  };
}

// 3. Read cache
export async function readClassroomCache() {
  const data = await redis.get(CACHE_KEY);

  if (data === null || data === undefined) {
    return null;
  }

  try {
    return typeof data === "string"
      ? JSON.parse(data)
      : data;
  } catch {
    return null;
  }
}

// 4. Write cache
export async function writeClassroomCache(classrooms) {
  await redis.set(
    CACHE_KEY,
    JSON.stringify(classrooms),
    { ex: CACHE_TTL }
  );
}

// 5. Rebuild cache from MongoDB
export async function rebuildClassroomCache() {
  const docs = await fetchPublicClassroomsFromDB();

  const serialized = docs.map(serializeClassroom);

  await writeClassroomCache(serialized);

  return serialized;
}

// 6. MAIN FUNCTION: Cache HIT / MISS handling
// export async function getPublicClassrooms() {

//   // Try Redis first
//   try {
//     const cachedData = await readClassroomCache();

//     // Cache HIT
//     if (cachedData !== null) {
//       console.log("Redis: CACHE HIT");
//       return cachedData;
//     }

//     console.log("Redis: CACHE MISS");

//   } catch (error) {
//     console.error("Redis GET error:", error);
//   }

//   // Cache MISS or Redis failure → MongoDB
//   const docs = await fetchPublicClassroomsFromDB();

//   const classrooms = docs.map(serializeClassroom);

//   // Try storing data in Redis
//   try {
//     await writeClassroomCache(classrooms);
//     console.log("Redis: CACHE UPDATED");
//   } catch (error) {
//     console.error("Redis SET error:", error);
//   }

//   // Always return MongoDB data
//   return classrooms;
// }
// export async function getPublicClassrooms() {
//   try {
//     const cachedData = await readClassroomCache();

//     if (cachedData !== null) {
//       console.log("REDIS CACHE HIT");
//       console.log("CACHED CLASSROOM COUNT:", cachedData.length);

//       return cachedData;
//     }

//     console.log("REDIS CACHE MISS");
//   } catch (error) {
//     console.error("REDIS GET ERROR:", error);
//   }

//   const docs = await fetchPublicClassroomsFromDB();

//   const classrooms = docs.map(serializeClassroom);

//   console.log("MONGODB CLASSROOM COUNT:", classrooms.length);

//   try {
//     await writeClassroomCache(classrooms);

//     console.log("REDIS CACHE UPDATED");
//   } catch (error) {
//     console.error("REDIS SET ERROR:", error);
//   }

//   return classrooms;
// }
export async function getPublicClassrooms() {
  try {
    const cachedData = await readClassroomCache();

    if (Array.isArray(cachedData)) {
      console.log("REDIS CACHE HIT:", cachedData.length);
      return cachedData;
    }

    console.log("REDIS CACHE MISS");
  } catch (error) {
    console.error("REDIS READ ERROR:", error);
  }

  // Fetch ALL existing public classrooms from MongoDB
  const docs = await fetchPublicClassroomsFromDB();

  const classrooms = docs.map(serializeClassroom);

  console.log("MONGODB PUBLIC CLASSROOMS:", classrooms.length);

  // Save all classrooms in Redis
  try {
    await writeClassroomCache(classrooms);

    console.log("REDIS CACHE SUCCESSFULLY BUILT");
  } catch (error) {
    console.error("REDIS WRITE ERROR:", error);
  }

  return classrooms;
}

// 7. Invalidate cache
export async function invalidateClassroomCache() {
  try {
    await redis.del(CACHE_KEY);
  } catch (error) {
    console.error("Redis DEL error:", error);
  }
}
