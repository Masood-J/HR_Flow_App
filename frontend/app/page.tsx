export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
      <div className="mb-4 w-fit rounded-full bg-blue-100 px-3 py-1 text-sm font-medium text-blue-800">
        HR Flow
      </div>
      <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">
        Your HR workflow starts here.
      </h1>
      <p className="mt-5 max-w-xl text-lg leading-8 text-slate-600">
        The Next.js frontend is ready. The FastAPI backend and SQLite database
        provide the foundation for the workflows ahead.
      </p>
      <div className="mt-8">
        <a
          className="inline-flex rounded-lg bg-blue-700 px-5 py-3 font-medium text-white transition-colors hover:bg-blue-800"
          href="http://localhost:8000/docs"
          rel="noreferrer"
          target="_blank"
        >
          Explore the API
        </a>
      </div>
    </main>
  );
}
