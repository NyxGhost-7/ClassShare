import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";

import { connectDB } from "../../../lib/mongodb";
import { authOptions } from "../../../lib/auth";

import cloudinary from "../../../lib/cloudinary";
import Resource from "../../../models/Resource";
import Classroom from "../../../models/Classroom";

function getResourceType(file) {
  const fileName =
    file.name?.toLowerCase() || "";

  const mimeType =
    file.type?.toLowerCase() || "";

  // IMAGE
  if (
    mimeType.startsWith("image/") ||
    /\.(jpg|jpeg|png|webp|gif)$/i.test(fileName)
  ) {
    return "image";
  }

  // VIDEO
  if (
    mimeType.startsWith("video/") ||
    /\.(mp4|webm|mov)$/i.test(fileName)
  ) {
    return "video";
  }

  // DOCUMENTS
  if (fileName.endsWith(".pdf")) {
    return "pdf";
  }

  if (fileName.endsWith(".doc")) {
    return "doc";
  }

  if (fileName.endsWith(".docx")) {
    return "docx";
  }

  if (fileName.endsWith(".ppt")) {
    return "ppt";
  }

  if (fileName.endsWith(".pptx")) {
    return "pptx";
  }

  return "other";
}



async function uploadToCloudinary(
  buffer,
  resourceType,
  originalFileName
) {
  let cloudinaryResourceType = "raw";

  if (resourceType === "image" || resourceType === "pdf") {
    cloudinaryResourceType = "image";
  } else if (resourceType === "video") {
    cloudinaryResourceType = "video";
  }

  let publicId;

  if (cloudinaryResourceType === "raw") {
    publicId = createPublicId(originalFileName);
  }

  // Read the same configuration used by Cloudinary SDK
  const config = cloudinary.config();

  if (
    !config.cloud_name ||
    !config.api_key ||
    !config.api_secret
  ) {
    throw new Error("Cloudinary credentials are missing");
  }

  // Multipart request
  const formData = new FormData();

  formData.append(
    "file",
    new Blob([buffer]),
    originalFileName
  );

  formData.append("folder", "classshare/resources");

  if (publicId) {
    formData.append("public_id", publicId);
  } else {
    formData.append("use_filename", "true");
    formData.append("unique_filename", "true");
  }

  // Server-side Basic Authentication
  const credentials = Buffer.from(
    `${config.api_key}:${config.api_secret}`
  ).toString("base64");

  const endpoint =
    `https://api.cloudinary.com/v1_1/${config.cloud_name}/${cloudinaryResourceType}/upload`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`
    },
    body: formData
  });

  const responseText = await response.text();

  let result;

  try {
    result = JSON.parse(responseText);
  } catch {
    result = null;
  }

  if (!response.ok) {
    const cloudinaryError =
      response.headers.get("x-cld-error");

    console.error("CLOUDINARY RAW RESPONSE:", {
      status: response.status,
      statusText: response.statusText,
      cloudinaryError,
      responseBody: responseText.slice(0, 2000)
    });

    throw new Error(
      cloudinaryError ||
      result?.error?.message ||
      `Cloudinary HTTP ${response.status}`
    );
  }

  console.log("CLOUDINARY SUCCESS:", {
    publicId: result.public_id,
    resourceType: result.resource_type,
    secureUrl: result.secure_url
  });

  return result;
}



export async function POST(request) {
  try {
    await connectDB();

    /*
     * AUTHENTICATION
     */

    const session =
      await getServerSession(
        authOptions
      );

    if (!session?.user?.id) {
      return NextResponse.json(
        {
          message: "Unauthorized",
        },
        {
          status: 401,
        }
      );
    }

    /*
     * FORM DATA
     */

    const formData =
      await request.formData();

    const file =
      formData.get("file");

    const title =
      formData.get("title");

    const description =
      formData.get("description");

    const classroomId =
      formData.get("classroomId");

    /*
     * VALIDATION
     */

    if (
      !file ||
      !title ||
      !classroomId
    ) {
      return NextResponse.json(
        {
          message:
            "File, title and classroom are required",
        },
        {
          status: 400,
        }
      );
    }

    /*
     * FILE SIZE
     *
     * 10 MB maximum
     */

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        {
          message:
            "File size must be less than 10MB",
        },
        {
          status: 400,
        }
      );
    }

    /*
     * FIND CLASSROOM
     */

    const classroom =
      await Classroom.findById(
        classroomId
      );

    if (!classroom) {
      return NextResponse.json(
        {
          message:
            "Classroom not found",
        },
        {
          status: 404,
        }
      );
    }

    /*
     * AUTHORIZATION
     *
     * Host or member can upload.
     */

    const userId =
      session.user.id.toString();

    const isHost =
      classroom.host
        .toString() === userId;

    const isMember =
      classroom.members?.some(
        (member) =>
          member.toString() === userId
      );

    if (!isHost && !isMember) {
      return NextResponse.json(
        {
          message:
            "You do not have permission to upload resources",
        },
        {
          status: 403,
        }
      );
    }

    /*
     * DETERMINE FILE TYPE
     */

    const type =
      getResourceType(file);

    let cloudinaryResourceType =
      "raw";

    if (type === "image") {
      cloudinaryResourceType =
        "image";
    }

    if (type === "video") {
      cloudinaryResourceType =
        "video";
    }

    console.log(
      "UPLOAD DETAILS:",
      {
        fileName: file.name,
        mimeType: file.type,
        type,
        cloudinaryResourceType,
        size: file.size,
      }
    );

    /*
     * FILE BUFFER
     */

    const bytes =
      await file.arrayBuffer();

    const buffer =
      Buffer.from(bytes);

    /*
     * CLOUDINARY UPLOAD
     */

    const uploadResult =
      await uploadToCloudinary(
        buffer,
        type,
        file.name
      );

    /*
     * CREATE RESOURCE
     */

    const resource =
      await Resource.create({
        title:
          title.trim(),

        description:
          description?.trim() || "",

        type,

        url:
          uploadResult.secure_url,

        publicId:
          uploadResult.public_id,

        resourceType:
          uploadResult.resource_type,

        originalName:
          file.name,

        classroom:
          classroomId,

        uploadedBy:
          userId,

        size:
          file.size,

        expiresAt:
          new Date(Date.now() +30 *24 *60 *60 *1000),
      });

    console.log(
      "RESOURCE CREATED:",
      resource._id
    );

    /*
     * SUCCESS
     */

    return NextResponse.json(
      {
        message: "File uploaded successfully", resource,
      },
      {
        status: 201,
      }
    );
  } catch (error) {
    console.error(
      "UPLOAD ERROR:",
      error
    );

    return NextResponse.json(
      {
        message: "File upload failed",
        error: error.message,
      },
      {
        status: 500,
      }
    );
  }
}