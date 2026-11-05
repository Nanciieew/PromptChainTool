"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ThemeSelect } from "./theme";
import { Icon } from "./icons";
export function Shell({
  email,
  children,
}: {
  email: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div className={`app-shell ${collapsed ? "collapsed" : ""}`}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside className="sidebar">
        <div className="sidebar-heading">
          <Link
            href="/chains"
            className="brand"
            aria-label="checked prompt chains"
          >
            <Image
              src="/brand/checked-face.png"
              alt=""
              width={34}
              height={34}
            />
            <span>
              checked<span className="brand-dot">✳</span>
            </span>
          </Link>
          <button
            className="icon-button sidebar-toggle"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
          >
            <Icon name="chevron" className={collapsed ? "" : "rotate"} />
          </button>
        </div>
        <span className="nav-eyebrow">THE HUMOR PROJECT</span>
        <nav aria-label="Main navigation">
          <Link
            href="/chains"
            className={pathname.startsWith("/chains") ? "active" : ""}
            aria-current={pathname.startsWith("/chains") ? "page" : undefined}
            title="Prompt chains"
          >
            <Icon name="chains" />
            <span>Prompt chains</span>
            <Icon name="arrow" size={15} />
          </Link>
          <Link
            href="/runs"
            className={pathname.startsWith("/runs") ? "active" : ""}
            aria-current={pathname.startsWith("/runs") ? "page" : undefined}
            title="Run history"
          >
            <Icon name="runs" />
            <span>Run history</span>
          </Link>
        </nav>
        <div className="sidebar-bottom">
          <ThemeSelect />
          <div className="account">
            <span className="avatar">{email.slice(0, 1).toUpperCase()}</span>
            <span className="account-text">
              <strong>{email}</strong>
              <small>Superadmin</small>
            </span>
            <form action="/auth/logout" method="post">
              <button
                className="icon-button"
                title="Sign out"
                aria-label="Sign out"
              >
                <Icon name="logout" size={17} />
              </button>
            </form>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span className="topbar-title">
            <span className="color-dots">
              <i />
              <i />
              <i />
            </span>
            THE PROMPT ROOM
          </span>
          <span className="topbar-note">GOOD INPUT. QUESTIONABLE OUTPUT.</span>
          <div className="mobile-theme">
            <ThemeSelect />
          </div>
          <form className="mobile-logout" action="/auth/logout" method="post">
            <button className="icon-button" aria-label="Sign out">
              <Icon name="logout" size={16} />
            </button>
          </form>
          <span className="admin-tag">
            <span /> SUPERADMIN
          </span>
        </header>
        <main id="main">{children}</main>
        <footer className="footer">
          <span>
            checked <span>© {new Date().getFullYear()} THE HUMOR PROJECT</span>
          </span>
          <span>MADE FOR A CHAIN REACTION. ↗</span>
        </footer>
      </div>
    </div>
  );
}
