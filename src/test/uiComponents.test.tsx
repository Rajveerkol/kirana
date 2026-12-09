import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { OnboardingScreen } from '@/pages/auth/OnboardingScreen';
import { LoginScreen } from '@/pages/auth/LoginScreen';
import { CashierLayout } from '@/layouts/CashierLayout';
import { StockManagerLayout } from '@/layouts/StockManagerLayout';
import { BarcodeScannerSheet } from '@/components/BarcodeScannerSheet';

describe('KIRANA OS UI Screens & Layouts', () => {
  it('renders Onboarding choices for Fresh Live Store and Demo Store without Owner/Rider/Customer App links', () => {
    render(
      <MemoryRouter>
        <OnboardingScreen />
      </MemoryRouter>,
    );

    expect(screen.getByText('KIRANA OS')).toBeInTheDocument();
    expect(screen.getByText('Start Fresh Live Store')).toBeInTheDocument();
    expect(screen.getByText('Explore Demo Store')).toBeInTheDocument();
    expect(screen.queryByText(/Owner Panel/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Delivery Rider/i)).not.toBeInTheDocument();
  });

  it('renders LoginScreen strictly with Cashier and Stock Manager workspaces only', () => {
    render(
      <MemoryRouter>
        <LoginScreen />
      </MemoryRouter>,
    );

    expect(screen.getByText('Select Workspace')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Cashier$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Stock Manager$/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Owner/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rider/i })).not.toBeInTheDocument();
  });

  it('renders CashierLayout with exact 5 mobile bottom nav tabs (Home, Billing, Khata, Bills, More)', () => {
    render(
      <MemoryRouter initialEntries={['/cashier/home']}>
        <CashierLayout>
          <div>Cashier Content</div>
        </CashierLayout>
      </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: /Cashier Bottom Navigation/i });
    expect(nav).toHaveTextContent('Home');
    expect(nav).toHaveTextContent('Billing');
    expect(nav).toHaveTextContent('Khata');
    expect(nav).toHaveTextContent('Bills');
    expect(nav).toHaveTextContent('More');
  });

  it('renders StockManagerLayout with exact 5 mobile bottom nav tabs (Home, Products, Inventory, Purchases, More)', () => {
    render(
      <MemoryRouter initialEntries={['/stock-manager/home']}>
        <StockManagerLayout>
          <div>Stock Content</div>
        </StockManagerLayout>
      </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: /Stock Manager Bottom Navigation/i });
    expect(nav).toHaveTextContent('Home');
    expect(nav).toHaveTextContent('Products');
    expect(nav).toHaveTextContent('Inventory');
    expect(nav).toHaveTextContent('Purchases');
    expect(nav).toHaveTextContent('More');
  });

  it('renders BarcodeScannerSheet with Back Camera, Front Camera, Flip & Photo fallback controls', () => {
    render(
      <BarcodeScannerSheet open onClose={() => {}} onDetected={() => {}} />,
    );

    expect(screen.getByRole('button', { name: /Back Camera/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Front Camera/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Flip/i })).toBeInTheDocument();
    expect(screen.getByText(/Capture \/ Upload Barcode Photo/i)).toBeInTheDocument();
  });
});
