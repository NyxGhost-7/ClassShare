
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { v2 as cloudinary } from "cloudinary";

import { connectDB } from "../../../../lib/mongodb";
import Classroom from "../../../../models/Classroom";
import Resource from "../../../../models/Resource";
import { authOptions } from "../../../../lib/auth";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// GET: Fetch classroom by ID
export async function GET(request) {
  try {
    await connectDB();

    const { searchParams } = new URL(request.url);
    const classroomId = searchParams.get("id");

    if (!classroomId) {
      return NextResponse.json(
        { message: "Classroom ID is required" },
        { status: 400 }
      );
    }

    if (!/^[a-fA-F0-9]{24}$/.test(classroomId)) {
      return NextResponse.json(
        { message: "Invalid classroom ID" },
        { status: 400 }
      );
    }

    const classroom = await Classroom.findById(classroomId)
      .populate("host", "name image email")
      .lean();

    if (!classroom) {
      return NextResponse.json(
        { message: "Classroom not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      classroom: {
        ...classroom,
        _id: String(classroom._id),
        host: classroom.host
          ? {
              ...classroom.host,
              _id: String(classroom.host._id),
            }
          : null,
        members: (classroom.members || []).map((member) =>
          String(member?._id || member)
        ),
      },
    });
  } catch (error) {
    console.error("GET CLASSROOM ERROR:", error);

    return NextResponse.json(
      { message: "Failed to fetch classroom" },
      { status: 500 }
    );
  }
}

// DELETE: Delete classroom and its resources
export async function DELETE(request, { params }) {
  try {
    await connectDB();

    const session = await getServerSession(authOptions);

    if (!session?.user?.id) {
      return NextResponse.json(
        { message: "Unauthorized" },
        { status: 401 }
      );
    }

    const { classroomId } = await params;

    const classroom = await Classroom.findById(classroomId);

    if (!classroom) {
      return NextResponse.json(
        { message: "Classroom not found" },
        { status: 404 }
      );
    }

    if (classroom.host.toString() !== session.user.id.toString()) {
      return NextResponse.json(
        { message: "Only the host can delete this classroom" },
        { status: 403 }
      );
    }

    const resources = await Resource.find({
      classroom: classroomId,
    });

    for (const resource of resources) {
      if (resource.publicId) {
        try {
          await cloudinary.uploader.destroy(resource.publicId, {
            resource_type: resource.resourceType || "raw",
          });
        } catch (error) {
          console.error("CLOUDINARY DELETE ERROR:", error);
        }
      }
    }

    await Resource.deleteMany({ classroom: classroomId });
    await Classroom.findByIdAndDelete(classroomId);

    return NextResponse.json({
      success: true,
      message: "Classroom and all resources deleted successfully",
    });
  } catch (error) {
    console.error("DELETE CLASSROOM ERROR:", error);

    return NextResponse.json(
      { message: "Failed to delete classroom" },
      { status: 500 }
    );
  }
}
