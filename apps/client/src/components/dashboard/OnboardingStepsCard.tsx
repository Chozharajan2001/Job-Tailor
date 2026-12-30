import { Link } from "react-router-dom";
import { ONBOARDING_STEPS } from "../../utils/dashboardOnboarding";

/**
 * Guided 3-step onboarding card for brand-new users (#7), shown on the
 * dashboard only while isDashboardEmpty() is true.
 */
export default function OnboardingStepsCard() {
  return (
    <div className="bg-gradient-to-r from-primary/5 to-indigo-600/5 border border-primary/20 rounded-2xl p-6">
      <h2 className="text-lg font-semibold">Get started in 3 steps</h2>
      <p className="text-sm text-muted-foreground mt-1">
        Welcome to JobTailor! Follow these steps to go from profile to a tracked
        application.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
        {ONBOARDING_STEPS.map((step, index) => (
          <div
            key={step.path}
            className="bg-white rounded-xl border p-4 space-y-2"
          >
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-primary text-white text-sm font-bold">
              {index + 1}
            </span>
            <h3 className="font-semibold">{step.title}</h3>
            <p className="text-sm text-muted-foreground">{step.description}</p>
            <Link
              to={step.path}
              className="inline-block text-sm font-medium text-primary hover:underline"
            >
              {step.cta} →
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}
