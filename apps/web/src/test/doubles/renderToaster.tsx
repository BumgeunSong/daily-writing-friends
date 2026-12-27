import { render } from '@testing-library/react';
import { toast } from 'sonner';
import { Toaster } from '@/shared/ui/sonner';
import { installDouble } from './installDouble';

/** 실제 Toaster를 그린다. 토스트는 호출 기록이 아니라 화면(`screen`)에서 단언한다. */
export function renderToaster(): void {
  installDouble<void>({
    install: () => {
      render(<Toaster />);
    },
    teardown: () => {
      toast.dismiss();
    },
  });
}
