
import { NextResponse } from "next/server";
import {
  readClassroomCache,
  writeClassroomCache,
  fetchPublicClassroomsFromDB,
  serializeClassroom,
} from "../../../../lib/classroom-cache";

function filterClassrooms(classrooms, search) {
  const value = search.toLowerCase();
  const looksLikeId = /^[a-f\d]{24}$/i.test(search);

  return classrooms.filter((classroom) => {
    if (classroom.name?.toLowerCase().includes(value)) return true;

    if (classroom.code?.toLowerCase().includes(value)) return true;

    if (
      looksLikeId &&
      String(classroom._id).toLowerCase() === value
    ) {
      return true;
    }

    return false;
  });
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search")?.trim() || "";

    let classrooms = null;
    let source = "mongodb";

    // 1. Read Redis
    try {
      classrooms = await readClassroomCache();

      if (classrooms !== null) {
        source = "redis";
        console.log("REDIS CACHE HIT");
      }
    } catch (error) {
      console.error("REDIS GET ERROR:", error);
      classrooms = null;
    }

    // 2. Cache miss → MongoDB
    if (classrooms === null) {
      console.log("REDIS CACHE MISS");

      const docs = await fetchPublicClassroomsFromDB();

      classrooms = docs.map(serializeClassroom);

      // 3. Store full list in Redis
      try {
        await writeClassroomCache(classrooms);
        console.log("REDIS CACHE UPDATED");
      } catch (error) {
        console.error("REDIS SET ERROR:", error);
      }
    }

    // 4. Search
    const filteredClassrooms = search
      ? filterClassrooms(classrooms, search)
      : classrooms;

    // 5. Response
    return NextResponse.json({
      success: true,
      count: filteredClassrooms.length,
      classrooms: filteredClassrooms,
      source,
    });
  } catch (error) {
    console.error("PUBLIC CLASSROOM API ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to fetch public classrooms",
        error:
          process.env.NODE_ENV === "development"
            ? error.message
            : undefined,
      },
      { status: 500 }
    );
  }
}
