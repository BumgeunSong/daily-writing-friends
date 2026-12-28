import { render } from '@testing-library/react';
import { toast } from 'sonner';
import { Toaster } from '@/shared/ui/sonner';
import { defineFake } from './defineFake';

/** 토스트를 띄우는 Toaster를 실제로 그린다. 토스트는 호출 기록이 아니라 화면(`screen`)에서 단언한다. */
export function fakeToaster(): void {
  defineFake<void>({
    install: () => {
      render(<Toaster />);
    },
    teardown: () => {
      toast.dismiss();
    },
  });
}
