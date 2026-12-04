'use client';

import { useRef, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { message } from 'antd';

import useConsultation from '../../../hooks/useConsultation';
import useAuth from '../../../hooks/useAuth';
import useConsultationPlans from '../../../hooks/useConsultationPlans';
import { trackEvent } from '../../../lib/fbpixel';

import GoalSelection from './GoalSelection';
import PlanSelection from './PlanSelection';

import PersonalInfoStep from '../../organisms/steps/PersonalInfoStep';
import GoalSpecificStep from '../../organisms/steps/GoalSpecificStep';
import PhotoUploadStep from '../../organisms/steps/PhotoUploadStep';
import PaymentStep from '../../organisms/steps/PaymentStep';
import SuccessStep from '../../organisms/steps/SuccessStep';

import ConsultationStepper from './ConsultationStepper';
import NavigationButtons from './NavigationButtons';
import { H3, Text } from '../../atoms/Typography';

export default function ConsultationFlow() {
  const { isAuthenticated } = useAuth();
  const consultationGoals = useConsultationPlans();

  const searchParams = useSearchParams();
  const goalParam = searchParams.get('goal');
  const initialGoal = consultationGoals.some((goal) => goal.id === goalParam)
    ? goalParam
    : null;

  const consultation = useConsultation(initialGoal);

  const flowRef = useRef(null);
  const isFirstRender = useRef(true);

  // Formik-validated steps expose { submit } via ref — handleNext triggers
  // validation through these instead of advancing directly (see below).
  const personalInfoStepRef = useRef(null);
  const goalFormStepRef = useRef(null);
  const photoStepRef = useRef(null);

  const {
    currentStep,
    selectedGoal,
    selectedPlan,
    formData,
    setSelectedGoal,
    setSelectedPlan,
    updateField,
    updateGoalData,
    next,
    previous,
    submitConsultation,
    isSubmitting,
  } = consultation;

  const selectedGoalConfig = consultationGoals.find(
    (goal) => goal.id === selectedGoal
  );

  const planStepIndex = 1;
  const personalInfoStepIndex = 2;
  const goalFormStepIndex = 3;
  const photoStepIndex = 4;

  // Steps that own a Formik instance advance themselves (via onValid, called
  // from inside their onSubmit) only once validation passes — handleNext
  // just triggers their submit and returns.
  const stepRefsByIndex = {
    [personalInfoStepIndex]: personalInfoStepRef,
    [goalFormStepIndex]: goalFormStepRef,
    [photoStepIndex]: photoStepRef,
  };

  const handleSelectGoal = (goalId) => {
    setSelectedGoal(goalId);
    next();
  };

  const handleSelectPlan = (plan) => {
    setSelectedPlan(plan);
    next();
  };

  const handleConsultantChange = (consultantId) => {
    setSelectedPlan((plan) => (plan ? { ...plan, consultantId } : plan));
  };

  const steps = [
    <GoalSelection
      key="goal"
      goals={consultationGoals}
      selectedGoal={selectedGoal}
      onSelect={handleSelectGoal}
    />,

    <PlanSelection
      key="plan"
      goal={selectedGoalConfig}
      plans={selectedGoalConfig?.plans || []}
      selectedPlan={selectedPlan}
      onSelect={handleSelectPlan}
      onConsultantChange={handleConsultantChange}
    />,

    <PersonalInfoStep
      key="personal"
      ref={personalInfoStepRef}
      formData={formData}
      updateField={updateField}
      onValid={next}
    />,

    <GoalSpecificStep
      key="goal-form"
      ref={goalFormStepRef}
      goal={selectedGoalConfig}
      formData={formData}
      updateGoalData={updateGoalData}
      onValid={next}
    />,

    <PhotoUploadStep
      key="photos"
      ref={photoStepRef}
      formData={formData}
      updateField={updateField}
      onValid={next}
    />,

    <PaymentStep
      key="payment"
      formData={formData}
      updateField={updateField}
      selectedPlan={selectedPlan}
    />,

    <SuccessStep key="success" goal={selectedGoalConfig} plan={selectedPlan} isAuthenticated={isAuthenticated} />,
  ];

  const isSuccessStep = currentStep === steps.length - 1;
  // Payment is the last step with a Next/Submit button — Success is a
  // read-only screen reached only after a successful submit.
  const isFinalFormStep = currentStep === steps.length - 2;
  const canProceed = currentStep === planStepIndex ? !!selectedPlan : true;

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    if (!flowRef.current) return;

    const top =
      flowRef.current.getBoundingClientRect().top +
      window.scrollY -
      96; // clear the fixed navbar

    window.scrollTo({ top, behavior: 'smooth' });
  }, [currentStep]);

  const handleNext = async () => {
    if (isFinalFormStep) {
      try {
        await submitConsultation();
        // Meta Pixel — a paid consultation was submitted.
        trackEvent('Lead', {
          content_name: selectedGoalConfig?.title || selectedGoal,
          content_category: 'consultation',
          value: selectedPlan?.discountedPrice ?? selectedPlan?.price,
          currency: 'PKR',
        });
        next();
      } catch (error) {
        message.error(
          error?.response?.data?.message ||
            'Something went wrong submitting your consultation. Please try again.'
        );
      }
      return;
    }

    const stepRef = stepRefsByIndex[currentStep];
    if (stepRef?.current) {
      // Triggers Formik's validation; onValid (= next) only fires from
      // inside that step's onSubmit once it passes.
      stepRef.current.submit();
      return;
    }

    next();
  };

  return (
    <div ref={flowRef} className="max-w-4xl mx-auto">
      {!isAuthenticated && !isSuccessStep && (
        <div className="mb-6 rounded-xl border border-border-light bg-overlay p-4 text-center">
          <H3 className="text-lg">You can continue as a guest</H3>
          <Text muted className="mt-1">
            Log in before starting if you want this consultation linked to your account. Or continue as a guest
            and our team will contact you using the details you provide.
          </Text>
          <Link href="/login" className="inline-block mt-3 text-sm font-semibold text-primary hover:underline">
            Log in (optional)
          </Link>
        </div>
      )}

      <ConsultationStepper
        currentStep={currentStep}
      />

      <div
        className="mt-8 glass border border-border-light rounded-3xl p-5 sm:p-6 md:p-8 border-t-4 shadow-xl transition-colors"
        style={{ borderTopColor: selectedGoalConfig?.color }}
      >

        {steps[currentStep]}

      </div>

      {!isSuccessStep && (
        <NavigationButtons
          currentStep={currentStep}
          totalSteps={steps.length - 1}
          isSubmitting={isSubmitting}
          canProceed={canProceed}
          hideNext={currentStep === planStepIndex}
          onNext={handleNext}
          onPrevious={previous}
        />
      )}

    </div>
  );
}