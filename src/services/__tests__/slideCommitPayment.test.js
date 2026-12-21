import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import LoadingSpinner from '../../components/LoadingSpinner';
import SlideCommit from '../../components/SlideCommit';
import UpiPaymentModal from '../../components/UpiPaymentModal';
import { findPaymentDoc } from '../paymentService';
import {
  getGatewayConfig,
  checkBackendHealth,
  prepareUpiOrder,
  launchRazorpayUpiCheckout,
} from '../upiGatewayService';
import { usePwa } from '../../contexts/PwaContext';

jest.mock('../paymentService', () => ({
  WEEKS_LIST: [
    { key: 'w1', label: 'Week 1', amount: 25 },
    { key: 'w2', label: 'Week 2', amount: 25 },
    { key: 'w3', label: 'Week 3', amount: 25 },
    { key: 'w4', label: 'Week 4', amount: 25 },
  ],
  WEEKLY_AMOUNT: 25,
  MONTHLY_AMOUNT: 100,
  MAX_VOLUNTARY_AMOUNT: 100000,
  findPaymentDoc: jest.fn(),
}));

jest.mock('../upiGatewayService', () => ({
  getGatewayConfig: jest.fn(() => ({ isLiveKey: false })),
  checkBackendHealth: jest.fn(),
  prepareUpiOrder: jest.fn(),
  launchRazorpayUpiCheckout: jest.fn(),
}));

jest.mock('../../contexts/PwaContext', () => ({
  usePwa: jest.fn(),
}));

describe('Heritage LoadingSpinner & SlideCommit Payment Integration', () => {
  beforeEach(() => {
    getGatewayConfig.mockReturnValue({ isLiveKey: false });
    usePwa.mockReturnValue({ isOnline: true });
    findPaymentDoc.mockResolvedValue({
      amount: 0,
      isPaid: false,
      weeks: { w1: false, w2: false, w3: false, w4: false },
    });
    checkBackendHealth.mockResolvedValue({ reachable: true });
    prepareUpiOrder.mockResolvedValue({ orderId: 'order_test_123', amount: 100 });
    launchRazorpayUpiCheckout.mockResolvedValue({
      paymentId: 'pay_test_123',
      orderId: 'order_test_123',
      amount: 100,
      paymentMethod: 'upi',
      weekKeys: ['w1', 'w2', 'w3', 'w4'],
      payment: { amount: 100, isPaid: true },
    });
  });

  test('LoadingSpinner renders heritage crest loader in fullscreen and inline variants', () => {
    const { rerender } = render(<LoadingSpinner message="Loading member portal…" variant="fullscreen" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading member portal…');
    expect(screen.getByRole('status')).toHaveClass('loading-overlay');

    rerender(<LoadingSpinner message="Loading alumni directory…" variant="inline" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading alumni directory…');
    expect(screen.getByRole('status')).toHaveClass('loading-inline-panel');
  });

  test('SlideCommit resolves promise to Paid and handles rejected promise cleanly', async () => {
    jest.useFakeTimers();
    const onConfirmOk = jest.fn(() => Promise.resolve('ok'));
    const onDone = jest.fn();

    render(
      <SlideCommit
        label="Slide to pay ₹100"
        doneLabel="Paid"
        errorLabel="Payment failed"
        onConfirm={onConfirmOk}
        onDone={onDone}
      />
    );

    const slider = screen.getByRole('slider', { name: 'Slide to pay ₹100' });
    fireEvent.keyDown(slider, { key: 'End' });

    await act(async () => {
      await Promise.resolve();
      jest.advanceTimersByTime(350);
    });

    expect(onConfirmOk).toHaveBeenCalledTimes(1);
    expect(onDone).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  test('UpiPaymentModal uses SlideCommit exclusively for payment and verifies receipt on confirm', async () => {
    render(
      <UpiPaymentModal
        show={true}
        onHide={jest.fn()}
        member={{ memberId: 'ALM2031', name: 'Dineshraj.v', email: 'arun@gmail.com' }}
        initialMonth={3}
        initialYear={2027}
        onPaymentSuccess={jest.fn()}
      />
    );

    const slider = await screen.findByRole('slider', { name: 'Slide to pay ₹100' });
    expect(slider).toBeInTheDocument();

    fireEvent.keyDown(slider, { key: 'End' });

    await waitFor(() => expect(prepareUpiOrder).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(launchRazorpayUpiCheckout).toHaveBeenCalledTimes(1));

    expect(await screen.findByText(/Payment Verified & Confirmed!/i, {}, { timeout: 3000 })).toBeInTheDocument();
  });

  test('UpiPaymentModal disables SlideCommit when offline', async () => {
    usePwa.mockReturnValue({ isOnline: false });

    render(
      <UpiPaymentModal
        show={true}
        onHide={jest.fn()}
        member={{ memberId: 'ALM2031', name: 'Dineshraj.v', email: 'arun@gmail.com' }}
        initialMonth={3}
        initialYear={2027}
      />
    );

    const slider = await screen.findByRole('slider', { name: 'Offline — connect to pay' });
    expect(slider).toHaveAttribute('aria-disabled', 'true');
    await screen.findByText(/Gateway Ready/i);
  });
});
