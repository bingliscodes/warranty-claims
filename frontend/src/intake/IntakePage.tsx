import { useQuery } from "@tanstack/react-query";
import { Navigate } from "react-router";
import { getOptions } from "@/api/client";
import { useMe } from "@/session/useMe";
import CustomerVehicleStep from "./CustomerVehicleStep";
import PhotosStep from "./PhotosStep";
import { useIntakeDraft } from "./useIntakeDraft";

/** Everything a step needs from the draft: its state and the functions that change it. */
export type Intake = ReturnType<typeof useIntakeDraft>;

/**
 * /intake: a tech files a new claim in two steps (design §8). Reviewers are sent to the list.
 * The draft is per user, so the form waits for the signed-in user before loading it.
 */
export default function IntakePage() {
  const { data: me } = useMe();
  if (!me) return null;
  if (me.role !== "tech") return <Navigate to="/" replace />;
  return <IntakeForm userId={me.id} />;
}

function IntakeForm({ userId }: { userId: number }) {
  const intake = useIntakeDraft(userId);
  // The damage labels and the company names used so far (GET /api/options).
  const options = useQuery({ queryKey: ["options"], queryFn: () => getOptions() });

  return (
    <div className="mx-auto grid max-w-xl gap-4">
      <h1 className="text-2xl font-semibold">New claim</h1>
      {intake.draft.step === 1 ? (
        <CustomerVehicleStep
          intake={intake}
          companies={options.data?.warranty_companies ?? []}
        />
      ) : (
        <PhotosStep intake={intake} options={options} userId={userId} />
      )}
    </div>
  );
}
