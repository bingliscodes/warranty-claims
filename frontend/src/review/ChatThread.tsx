import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { Message } from "@/api/types";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { postMessage } from "@/api/client";

const ROLE = { tech: "Tech", reviewer: "Reviewer" };

/** "2026-12-03T19:15:00Z" → "Dec 3, 2:15 PM", in the browser's time zone. */
function sentAt(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * The claim's chat between the tech and the reviewers (design §10), oldest first. The page owns
 * `messages` and checks for new ones every 10 seconds.
 */
export default function ChatThread({
  claimId,
  messages,
}: {
  claimId: number;
  messages: Message[];
}) {
  // What's typed in the box. A failed send keeps it (design §9).
  const [text, setText] = useState("");

  const queryClient = useQueryClient();
  const send = useMutation({
    mutationFn: () => postMessage(claimId, text),
    onSuccess: () => {
      setText("");
      queryClient.invalidateQueries({
        queryKey: ["claim", claimId, "messages"],
      });
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Messages</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        {messages.length === 0 && (
          <p className="text-sm text-muted-foreground">No messages yet</p>
        )}
        <ol className="grid gap-3">
          {messages.map((m) => (
            <li key={m.id} className="grid gap-0.5">
              <p className="text-sm text-muted-foreground">
                {m.sender.name} ({ROLE[m.sender.role]}) · {sentAt(m.created_at)}
              </p>
              <p className="whitespace-pre-wrap">{m.contents}</p>
            </li>
          ))}
        </ol>

        <div className="grid gap-1.5">
          <Label htmlFor="message">Message</Label>
          <Textarea
            id="message"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        {send.error && (
          <Alert variant="destructive">
            <AlertDescription>{send.error.message}</AlertDescription>
          </Alert>
        )}
        <Button
          className="justify-self-end"
          onClick={() => send.mutate()}
          disabled={text.trim() === "" || send.isPending}
        >
          Send
        </Button>
      </CardContent>
    </Card>
  );
}
