import { redirect } from "next/navigation";
import { isAccessCodeConfigured, sanitizeNextPath } from "@/lib/auth/access";
import { LoginForm } from "./form";

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams: Promise<{ next?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  if (!isAccessCodeConfigured()) {
    redirect("/");
  }

  const params = await searchParams;
  const nextPath = sanitizeNextPath(params?.next);

  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-line bg-paper p-8 shadow-sm">
        <h1 className="text-xl font-semibold text-ink">ClaimCheck Access</h1>
        <p className="mt-2 text-sm text-muted">
          This demo is protected by an access code. Enter the code below to proceed.
        </p>
        <LoginForm nextPath={nextPath} />
      </div>
    </main>
  );
}
