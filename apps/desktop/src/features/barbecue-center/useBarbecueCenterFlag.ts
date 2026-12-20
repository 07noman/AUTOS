import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { getCustomBillEnabledForCurrentUser } from '@/lib/app-settings';
import { BARBECUE_CENTER_EMAIL, isBarbecueCenterUser } from '@/config/barbecueItems';

/**
 * Returns true ONLY when the logged-in user is brbarbequecenter@gmail.com
 * AND app_settings.custom_bill_enabled == 1.
 *
 * For ALL other accounts, returns { isBarbecueCenter: false, isChecking: false }
 * immediately with ZERO extra Supabase queries.
 */
export function useBarbecueCenterFlag() {
  const { user } = useAuth();
  const isTargetEmail = Boolean(
    user?.email && user.email.trim().toLowerCase() === BARBECUE_CENTER_EMAIL
  );

  const [enabledFlag, setEnabledFlag] = useState<number>(0);
  const [isChecking, setIsChecking] = useState<boolean>(isTargetEmail);

  useEffect(() => {
    if (!isTargetEmail) {
      setEnabledFlag(0);
      setIsChecking(false);
      return;
    }

    let active = true;
    setIsChecking(true);

    void getCustomBillEnabledForCurrentUser()
      .then((val) => {
        if (active) setEnabledFlag(val);
      })
      .catch(() => {
        if (active) setEnabledFlag(0);
      })
      .finally(() => {
        if (active) setIsChecking(false);
      });

    return () => {
      active = false;
    };
  }, [isTargetEmail, user?.id]);

  return {
    isBarbecueCenter: isBarbecueCenterUser(user?.email, enabledFlag),
    isTargetEmail,
    customBillEnabled: enabledFlag,
    isChecking,
  };
}
