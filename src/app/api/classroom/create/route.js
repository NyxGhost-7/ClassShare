
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { randomBytes } from "crypto";

import { connectDB } from "../../../../lib/mongodb";
import Classroom from "../../../../models/Classroom";
import User from "../../../../models/User";
import { authOptions } from "../../../../lib/auth";
import { invalidateClassroomCache } from "../../../../lib/classroom-cache";

function generateCode() {
  return `CLS-${randomBytes(4).toString("hex").toUpperCase()}`;
}

async function generateUniqueCode() {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateCode();

    if (!(await Classroom.exists({ code }))) {
      return code;
    }
  }

  throw new Error("Unable to generate unique classroom code");
}

export async function POST(request) {
  try {
    // 1. Connect to MongoDB
    await connectDB();

    // 2. Authentication
    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          success: false,
          message: "You must be logged in",
        },
        { status: 401 }
      );
    }

    // 3. Find authenticated user
    const user = await User.findById(session.user.id);

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: "User not found",
        },
        { status: 404 }
      );
    }

    // 4. Parse request body
    let body;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid JSON body",
        },
        { status: 400 }
      );
    }

    const { name, description, privacy } = body || {};

    // 5. Validate classroom name
    if (typeof name !== "string" || !name.trim()) {
      return NextResponse.json(
        {
          success: false,
          message: "Classroom name is required",
        },
        { status: 400 }
      );
    }

    if (name.trim().length > 100) {
      return NextResponse.json(
        {
          success: false,
          message: "Classroom name cannot exceed 100 characters",
        },
        { status: 400 }
      );
    }

    // 6. Validate description
    if (
      description !== undefined &&
      typeof description !== "string"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid description",
        },
        { status: 400 }
      );
    }

    // 7. Validate privacy
    if (!["public", "private"].includes(privacy)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid classroom privacy",
        },
        { status: 400 }
      );
    }

    // 8. Generate unique code for private classroom
    let code;

    if (privacy === "private") {
      try {
        code = await generateUniqueCode();
      } catch (error) {
        console.error("Classroom code generation failed:", error);

        return NextResponse.json(
          {
            success: false,
            message: "Could not generate classroom code",
          },
          { status: 503 }
        );
      }
    }

    // 9. Create classroom in MongoDB
    const classroom = await Classroom.create({
      name: name.trim(),
      description: description?.trim() || "",
      host: user._id,
      privacy,
      ...(code && { code }),
      members: [user._id],
    });

    console.log(
      "Classroom created:",
      classroom._id.toString()
    );

    // 10. Invalidate public classroom cache
    if (privacy === "public") {
      try {
        await invalidateClassroomCache();
        console.log("Public classroom cache invalidated");
      } catch (cacheError) {
        // Classroom creation must not fail because Redis is unavailable.
        console.error(
          "Public classroom cache invalidation failed:",
          cacheError
        );
      }
    }

    // 11. Success response
    return NextResponse.json(
      {
        success: true,
        message: "Classroom created successfully",
        classroom,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("CREATE CLASSROOM ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Failed to create classroom",
      },
      { status: 500 }
    );
  }
}
