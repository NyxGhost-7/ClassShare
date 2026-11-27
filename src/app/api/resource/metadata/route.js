
import { NextResponse } from "next/server";
import { OfficeParser } from "officeparser";

export const runtime = "nodejs";

function filenameTitle(name = "") {
  return name
    .replace(/\.[^/.]+$/, "")
    .replace(/[_-]+/g, " ")
    .trim();
}

export async function POST(request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || typeof file.arrayBuffer !== "function") {
      return NextResponse.json(
        { message: "File is required" },
        { status: 400 }
      );
    }

    if (file.size > 10 * 1024 * 1024) {
      return NextResponse.json(
        { message: "Maximum file size is 10MB" },
        { status: 400 }
      );
    }

    const extension = file.name.split(".").pop().toLowerCase();

    let title = "";
    let source = "filename";

    if (["pdf", "docx", "pptx"].includes(extension)) {
      try {
        const buffer = Buffer.from(await file.arrayBuffer());

        const document = await OfficeParser.parseOffice(buffer);

        if (document.metadata?.title?.trim()) {
          title = document.metadata.title.trim();
          source = "document";
        }
      } catch (error) {
        console.error("METADATA EXTRACTION ERROR:", error);
      }
    }

    if (!title) {
      title = filenameTitle(file.name);
    }

    return NextResponse.json({
      title,
      source,
      originalName: file.name
    });

  } catch (error) {
    console.error("METADATA API ERROR:", error);

    return NextResponse.json(
      { message: "Could not inspect document" },
      { status: 500 }
    );
  }
}
