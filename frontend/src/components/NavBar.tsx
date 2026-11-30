import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";
import { endSession } from "@/api/client";
import { TestModeBanner } from "@/components/TestModeBanner";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button, buttonVariants } from "@/components/ui/button";
import { useMe } from "@/session/useMe";

export function NavBar() {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // Design §6: end the session, forget the cached user (so the old name can't flash), then pick again.
  // onSettled, not onSuccess: even if the DELETE fails, picking a role gives the browser a new cookie.
  const switchRole = useMutation({
    mutationFn: () => endSession(),
    onSettled: () => {
      queryClient.clear();
      navigate("/start", { replace: true });
    },
  });

  return (
    <header className="border-b">
      <TestModeBanner />
      <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-1 px-2 py-2 sm:gap-2 sm:px-4">
        {/* Links styled as buttons: Base UI's Button would add role="button" to them. */}
        <Link to="/" className={buttonVariants({ variant: "ghost" })}>
          Claims
        </Link>
        {/* Design §8: techs start a claim from here; reviewers don't file claims. */}
        {me?.role === "tech" && (
          <Link to="/intake" className={buttonVariants({ variant: "ghost" })}>
            New claim
          </Link>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {/* Hidden on a phone, where the bar is too narrow for it; Profile shows the name. */}
          <span className="hidden px-2 text-sm text-muted-foreground sm:inline">{me?.name}</span>
          <Link to="/profile" className={buttonVariants({ variant: "ghost" })}>
            Profile
          </Link>
          <ThemeToggle />
          <Button
            variant="outline"
            onClick={() => switchRole.mutate()}
            disabled={switchRole.isPending}
          >
            Switch role
          </Button>
        </div>
      </nav>
    </header>
  );
}
