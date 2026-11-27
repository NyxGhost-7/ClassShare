
export default function UploadPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-black text-white">
          <div className="flex items-center gap-3 text-slate-400">

            <Loader2
              size={22}
              className="animate-spin"
            />

            Loading upload page...

          </div>
        </div>
      }
    >
      <UploadContent />
    </Suspense>
  );
}