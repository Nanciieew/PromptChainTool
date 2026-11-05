import Image from "next/image";
import { ThemeSelect } from "@/components/theme";
import { authConfigured } from "@/lib/db";
import { safeReturnPath } from "@/lib/validation";
import { Icon } from "@/components/icons";
export const dynamic = "force-dynamic";
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;
  const configured = authConfigured();
  const errors: Record<string, string> = {
    access_denied:
      "This tool is available to approved superadmins only. Try a different Google account.",
    oauth: "Sign-in could not be completed. Please try again.",
    verification: "We couldn't verify your access. Please try again.",
  };
  return (
    <main className="login-page">
      <header className="login-top">
        <div className="brand">
          <Image src="/brand/checked-face.png" width={36} height={36} alt="" />
          <span>
            checked<span className="brand-dot">✳</span>
          </span>
        </div>
        <ThemeSelect />
      </header>
      <div className="login-layout">
        <section>
          <p className="eyebrow">
            <span>✳</span> THE HUMOR PROJECT / PROMPT ROOM
          </p>
          <h1>
            GOOD HUMOR.
            <br />
            GREAT{" "}
            <em>
              CHAIN
              <br />
              REACTIONS.
            </em>
          </h1>
          <p className="login-description">
            Turn an image into an observation. An observation into a joke.
            <br />A joke into something worth sending to the group chat.
          </p>
          <div className="login-chain">
            <span>
              <Icon name="image" />
              Input
            </span>
            <Icon name="arrow" />
            <span>
              <Icon name="chains" />A little magic
            </span>
            <Icon name="arrow" />
            <span>
              <Icon name="sparkle" />
              Output
            </span>
          </div>
        </section>
        <section className="login-card">
          <span className="sticker">STAFF ONLY ↗</span>
          <p className="eyebrow">YOUR IDEAS, IN ORDER</p>
          <h2>
            ENTER THE
            <br />
            PROMPT ROOM.
          </h2>
          <p>
            Build chains. Connect ideas.
            <br />
            See what comes out the other end.
          </p>
          {params.error && (
            <div className="notice error" role="alert">
              {errors[params.error] ?? errors.oauth}
            </div>
          )}
          {configured ? (
            <form action="/auth/login" method="post">
              <input
                type="hidden"
                name="next"
                value={safeReturnPath(params.next ?? null)}
              />
              <button className="button primary login-button">
                Continue with Google <Icon name="arrow" />
              </button>
            </form>
          ) : (
            <div className="notice">
              <strong>Connect your project</strong>
              <p>
                Add the shared Supabase URL and publishable key to{" "}
                <code>.env.local</code>, then restart the app. Setup
                instructions are in the README.
              </p>
            </div>
          )}
          <p className="tiny muted">
            ACCESS IS LIMITED TO THE HUMOR PROJECT SUPERADMINS.
          </p>
        </section>
      </div>
      <footer className="login-footer">
        LESS COPY + PASTE. MORE CHAIN REACTIONS. <span>✳</span> BUILT BY THE
        HUMOR PROJECT.
      </footer>
    </main>
  );
}
