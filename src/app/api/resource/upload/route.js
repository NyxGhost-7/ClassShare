
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { randomInt, randomUUID } from "node:crypto";

import { connectDB } from "../../../../lib/mongodb";
import { authOptions } from "../../../../lib/auth";
import Resource from "../../../../models/Resource";
import Classroom from "../../../../models/Classroom";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_FILES = 20;
const CLOUDINARY_FOLDER = "classshare/resources";

// ==========================================
// 1. DETECT RESOURCE TYPE
// ==========================================

function getResourceType(file) {
  const fileName = file.name?.toLowerCase() || "";
  const mimeType = file.type?.toLowerCase() || "";

  if (
    mimeType.startsWith("image/") ||
    /\.(jpg|jpeg|png|webp|gif)$/i.test(fileName)
  ) {
    return "image";
  }

  if (
    mimeType.startsWith("video/") ||
    /\.(mp4|webm|mov|mkv)$/i.test(fileName)
  ) {
    return "video";
  }

  if (fileName.endsWith(".pdf")) return "pdf";
  if (fileName.endsWith(".doc")) return "doc";
  if (fileName.endsWith(".docx")) return "docx";
  if (fileName.endsWith(".ppt")) return "ppt";
  if (fileName.endsWith(".pptx")) return "pptx";

  return "other";
}

// ==========================================
// 2. GENERATE UNIQUE PUBLIC ID
// ==========================================

function createPublicId(fileName) {
  const extension = fileName.includes(".")
    ? `.${fileName.split(".").pop().toLowerCase()}`
    : "";

  const baseName = fileName
    .replace(/\.[^/.]+$/, "")
    .replace(/[^a-zA-Z0-9-_]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return `${baseName || "file"}-${Date.now()}-${randomUUID()}${extension}`;
}

// ==========================================
// 3. GET CLOUDINARY ACCOUNTS
// ==========================================

function getCloudinaryAccounts() {
  const accounts = [];

  for (let i = 1; i <= 4; i++) {
    const cloudName =
      process.env[`CLOUDINARY_CLOUD_NAME_${i}`];

    const apiKey =
      process.env[`CLOUDINARY_API_KEY_${i}`];

    const apiSecret =
      process.env[`CLOUDINARY_API_SECRET_${i}`];

    const hasAny = Boolean(
      cloudName || apiKey || apiSecret
    );

    const hasAll = Boolean(
      cloudName && apiKey && apiSecret
    );

    if (hasAny && !hasAll) {
      throw new Error(
        `Cloudinary account ${i} is incomplete`
      );
    }

    if (hasAll) {
      accounts.push({
        id: `cloudinary-${i}`,
        cloudName,
        apiKey,
        apiSecret
      });
    }
  }

  if (!accounts.length) {
    throw new Error(
      "No Cloudinary accounts configured"
    );
  }

  return accounts;
}

// ==========================================
// 4. RANDOM CLOUDINARY ACCOUNT
// ==========================================

function getRandomCloudinaryAccount() {
  const accounts = getCloudinaryAccounts();

  const selected =
    accounts[randomInt(accounts.length)];

  console.log("SELECTED CLOUDINARY:", {
    accountId: selected.id,
    cloudName: selected.cloudName
  });

  return selected;
}

// ==========================================
// 5. UPLOAD TO CLOUDINARY
// ==========================================

async function uploadToCloudinary(
  buffer,
  resourceType,
  originalFileName
) {
  const account = getRandomCloudinaryAccount();

  let cloudinaryResourceType = "raw";

  if (resourceType === "image" || resourceType === "pdf") {
    cloudinaryResourceType = "image";
  } else if (resourceType === "video") {
    cloudinaryResourceType = "video";
  }

  const publicId =
    cloudinaryResourceType === "raw"
      ? createPublicId(originalFileName)
      : null;

  const formData = new FormData();

  formData.append(
    "file",
    new Blob([buffer]),
    originalFileName
  );

  formData.append(
    "folder",
    CLOUDINARY_FOLDER
  );

  if (publicId) {
    formData.append("public_id", publicId);
  } else {
    formData.append("use_filename", "true");
    formData.append("unique_filename", "true");
  }

  const endpoint =
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(account.cloudName)}/${cloudinaryResourceType}/upload`;

  const authorization = Buffer.from(
    `${account.apiKey}:${account.apiSecret}`
  ).toString("base64");

  console.log("CLOUDINARY UPLOAD REQUEST:", {
    accountId: account.id,
    cloudName: account.cloudName,
    resourceType: cloudinaryResourceType,
    fileName: originalFileName
  });

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Basic ${authorization}`
    },
    body: formData
  });

  const responseText = await response.text();

  let result = null;

  try {
    result = responseText
      ? JSON.parse(responseText)
      : null;
  } catch {
    // Invalid JSON response
  }

  if (!response.ok) {
    const message =
      result?.error?.message ||
      responseText ||
      `Cloudinary HTTP ${response.status}`;

    console.error("CLOUDINARY UPLOAD FAILED:", {
      accountId: account.id,
      cloudName: account.cloudName,
      status: response.status,
      message
    });

    const error = new Error(message);
    error.http_code = response.status;

    throw error;
  }

  if (
    !result?.secure_url ||
    !result?.public_id ||
    !result?.resource_type
  ) {
    throw new Error(
      "Cloudinary returned invalid upload information"
    );
  }

  console.log("CLOUDINARY UPLOAD SUCCESS:", {
    accountId: account.id,
    cloudName: account.cloudName,
    publicId: result.public_id,
    resourceType: result.resource_type
  });

  return {
    result,
    account
  };
}

// ==========================================
// 6. CLEANUP CLOUDINARY FILE
// ==========================================

async function cleanupCloudinary(upload) {
  if (
    !upload?.result?.public_id ||
    !upload?.account
  ) {
    return;
  }

  const { result, account } = upload;

  try {
    const formData = new FormData();

    formData.append(
      "public_id",
      result.public_id
    );

    formData.append(
      "invalidate",
      "true"
    );

    const endpoint =
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(account.cloudName)}/${result.resource_type}/destroy`;

    const authorization = Buffer.from(
      `${account.apiKey}:${account.apiSecret}`
    ).toString("base64");

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Basic ${authorization}`
      },
      body: formData
    });

    const responseText = await response.text();

    let data = null;

    try {
      data = responseText
        ? JSON.parse(responseText)
        : null;
    } catch {
      // Invalid JSON response
    }

    if (!response.ok || data?.result !== "ok") {
      console.error("CLOUDINARY CLEANUP FAILED:", {
        accountId: account.id,
        cloudName: account.cloudName,
        publicId: result.public_id,
        status: response.status,
        response: data || responseText
      });

      return;
    }

    console.log("CLOUDINARY CLEANUP SUCCESS:", {
      accountId: account.id,
      publicId: result.public_id
    });

  } catch (error) {
    console.error("CLOUDINARY CLEANUP ERROR:", {
      accountId: account.id,
      message: error.message
    });
  }
}

// ==========================================
// 7. MAIN POST API
// ==========================================

export async function POST(request) {
  try {
    await connectDB();

    // AUTHENTICATION

    const session = await getServerSession(
      authOptions
    );

    const userId = session?.user?.id
      ? session.user.id.toString()
      : null;

    // FORM DATA

    const formData = await request.formData();

    let rawFiles = formData.getAll("files");

    // Legacy single-file support

    if (rawFiles.length === 0) {
      const singleFile = formData.get("file");

      if (singleFile !== null) {
        rawFiles = [singleFile];
      }
    }

    const files = rawFiles.filter(
      (item) =>
        typeof item !== "string" &&
        item &&
        typeof item.arrayBuffer === "function"
    );

    const descriptionValue =
      formData.get("description");

    const description =
      typeof descriptionValue === "string"
        ? descriptionValue
        : "";

    const classroomIdValue =
      formData.get("classroomId");

    const classroomId =
      typeof classroomIdValue === "string"
        ? classroomIdValue
        : "";

    // ======================================
    // TITLE HANDLING
    // ======================================

    let titles = [];

    const rawTitles = formData.get("titles");

    if (rawTitles !== null) {
      if (typeof rawTitles !== "string") {
        return NextResponse.json(
          { message: "Invalid titles format" },
          { status: 400 }
        );
      }

      try {
        titles = JSON.parse(rawTitles);
      } catch {
        return NextResponse.json(
          { message: "Invalid titles JSON" },
          { status: 400 }
        );
      }

    } else if (files.length === 1) {
      const singleTitle = formData.get("title");

      titles = [
        typeof singleTitle === "string"
          ? singleTitle
          : ""
      ];
    }

    // ======================================
    // VALIDATION
    // ======================================

    if (!files.length) {
      return NextResponse.json(
        { message: "At least one file is required" },
        { status: 400 }
      );
    }

    if (rawFiles.length !== files.length) {
      return NextResponse.json(
        { message: "Invalid file data received" },
        { status: 400 }
      );
    }

    if (files.length > MAX_FILES) {
      return NextResponse.json(
        {
          message: `Maximum ${MAX_FILES} files allowed`
        },
        { status: 400 }
      );
    }

    if (
      !Array.isArray(titles) ||
      titles.length !== files.length ||
      !titles.every(
        (title) =>
          typeof title === "string" &&
          title.trim().length > 0
      )
    ) {
      return NextResponse.json(
        {
          message:
            "A valid title is required for every file"
        },
        { status: 400 }
      );
    }

    if (!/^[a-f\d]{24}$/i.test(classroomId)) {
      return NextResponse.json(
        { message: "Invalid classroom ID" },
        { status: 400 }
      );
    }

    for (const file of files) {
      if (file.size <= 0) {
        return NextResponse.json(
          { message: `${file.name} is empty` },
          { status: 400 }
        );
      }

      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json(
          {
            message:
              `${file.name} exceeds the 10MB limit`
          },
          { status: 400 }
        );
      }
    }

    // CHECK CLOUDINARY CONFIGURATION

    getCloudinaryAccounts();

    // ======================================
    // FIND CLASSROOM
    // ======================================

    const classroom = await Classroom.findById(
      classroomId
    );

    if (!classroom) {
      return NextResponse.json(
        { message: "Classroom not found" },
        { status: 404 }
      );
    }

    // ======================================
    // AUTHORIZATION
    // ======================================

    const isPublic =
      classroom.privacy === "public";

    const isHost = Boolean(
      userId &&
      classroom.host?.toString() === userId
    );

    const isMember = Boolean(
      userId &&
      classroom.members?.some(
        (member) =>
          member.toString() === userId
      )
    );

    if (!isPublic && !isHost && !isMember) {
      return NextResponse.json(
        {
          message:
            "You must be a member of this private classroom to upload resources"
        },
        { status: 403 }
      );
    }

    // ======================================
    // SEQUENTIAL FILE UPLOAD
    // ======================================

    const resources = [];
    const failures = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const title = titles[i].trim();

      let uploaded = null;

      try {
        console.log("UPLOAD DETAILS:", {
          fileName: file.name,
          title,
          mimeType: file.type,
          size: file.size,
          userId: userId || "anonymous",
          classroomPrivacy: classroom.privacy
        });

        const type = getResourceType(file);

        const bytes = await file.arrayBuffer();

        const buffer = Buffer.from(bytes);

        // Random Cloudinary account for each file

        uploaded = await uploadToCloudinary(
          buffer,
          type,
          file.name
        );

        const uploadResult = uploaded.result;

        // SAVE TO MONGODB

        const resource = await Resource.create({
          title,

          description: description.trim(),

          type,

          url: uploadResult.secure_url,

          publicId: uploadResult.public_id,

          resourceType: uploadResult.resource_type,

          originalName: file.name,

          classroom: classroomId,

          uploadedBy: userId || null,

          size: file.size,

          cloudName: uploaded.account.cloudName,

          cloudinaryAccountId: uploaded.account.id

          // No expiresAt
        });

        resources.push(resource);

        console.log("RESOURCE CREATED:", {
          id: resource._id.toString(),
          title: resource.title,
          cloudName: uploaded.account.cloudName,
          accountId: uploaded.account.id
        });

      } catch (error) {
        console.error(
          `UPLOAD FAILED: ${file.name}`,
          {
            message: error.message,
            http_code: error.http_code
          }
        );

        // Cleanup only when Cloudinary had uploaded successfully

        if (uploaded) {
          await cleanupCloudinary(uploaded);
        }

        failures.push({
          fileName: file.name,
          title,
          message:
            error.message || "Upload failed"
        });
      }
    }

    // ======================================
    // FINAL RESPONSE
    // ======================================

    const hasFailures = failures.length > 0;

    const status = hasFailures
      ? resources.length > 0
        ? 207
        : 500
      : 201;

    return NextResponse.json(
      {
        message: hasFailures
          ? resources.length > 0
            ? "Upload completed with some failures"
            : "All file uploads failed"
          : "All files uploaded successfully",

        total: files.length,

        uploaded: resources.length,

        failed: failures.length,

        resources,

        failures
      },
      { status }
    );

  } catch (error) {
    console.error(
      "UPLOAD RESOURCE ERROR:",
      error
    );

    return NextResponse.json(
      {
        message:
          error.message || "Upload failed"
      },
      { status: 500 }
    );
  }
}
