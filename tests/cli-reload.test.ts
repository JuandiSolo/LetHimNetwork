/**
 * Test reload command with confirmation
 */
import { describe, it, expect } from 'vitest';
import { executeCliOption, createTerminalSession } from '@core/cli';
import { createInitialRouterState } from '@core/cliMenu';
import { createPhysicalAssignment } from '@core/scenario';

describe('CLI Reload Command', () => {
  const seed = 12345;
  const physicalAssignment = createPhysicalAssignment(seed);

  it('should handle reload with confirm', () => {
    let routerState = createInitialRouterState('R1', physicalAssignment, seed);
    routerState.running.hostname = 'TestRouter';
    // Set some startup config
    routerState.startup = {
      hostname: 'TestRouter',
      interfaces: {
        'GigabitEthernet0/0': { ip: '192.168.10.1', mask: '255.255.255.0', shutdown: false },
        'GigabitEthernet0/1': { ip: '192.168.20.1', mask: '255.255.255.0', shutdown: false },
      },
      rip: { enabled: true, version: 1, networks: ['192.168.10.0', '192.168.20.0'] },
    };

    let session = createTerminalSession('R1', routerState);
    session.mode = 'privileged';

    // 1. First call to reload - should set pendingConfirm
    let result = executeCliOption('R1', routerState, session, 'reload', physicalAssignment, null);
    routerState = result.newRouterState;
    session = result.newSession;

    console.log('After first reload call:');
    console.log('pendingConfirm:', session.pendingConfirm);
    console.log('output:', session.output);

    expect(session.pendingConfirm).toBe('reload');
    expect(result.awaitingConfirm).toBe('reload');
    expect(session.output.some(l => l.includes('Proceed with reload? [confirm]'))).toBe(true);

    // 2. Second call with confirm - should execute reload
    result = executeCliOption('R1', routerState, session, 'confirm', physicalAssignment, null);
    routerState = result.newRouterState;
    session = result.newSession;

    console.log('After confirm:');
    console.log('pendingConfirm:', session.pendingConfirm);
    console.log('output:', session.output);

    expect(session.pendingConfirm).toBeUndefined();
    // Should have boot messages
    expect(session.output.some(l => l.includes('System Bootstrap'))).toBe(true);
    expect(session.output.some(l => l.includes('Press RETURN to get started!'))).toBe(true);
    // Mode should be back to user
    expect(session.mode).toBe('user');
    // Running config should be restored from startup
    expect(routerState.running.interfaces['GigabitEthernet0/0'].ip).toBe('192.168.10.1');
  });

  it('should handle reload with cancel', () => {
    let routerState = createInitialRouterState('R1', physicalAssignment, seed);
    routerState.running.hostname = 'TestRouter';
    routerState.startup = {
      hostname: 'TestRouter',
      interfaces: {
        'GigabitEthernet0/0': { ip: '192.168.10.1', mask: '255.255.255.0', shutdown: false },
      },
      rip: { enabled: true, version: 1, networks: ['192.168.10.0'] },
    };

    let session = createTerminalSession('R1', routerState);
    session.mode = 'privileged';

    // 1. First call to reload
    let result = executeCliOption('R1', routerState, session, 'reload', physicalAssignment, null);
    routerState = result.newRouterState;
    session = result.newSession;

    expect(session.pendingConfirm).toBe('reload');

    // 2. Call with cancel
    result = executeCliOption('R1', routerState, session, 'cancel', physicalAssignment, null);
    routerState = result.newRouterState;
    session = result.newSession;

    console.log('After cancel:');
    console.log('pendingConfirm:', session.pendingConfirm);
    console.log('output:', session.output);

    expect(session.pendingConfirm).toBeUndefined();
    expect(session.output.some(l => l.includes('Operación cancelada'))).toBe(true);
    // Should NOT have boot messages
    expect(session.output.some(l => l.includes('System Bootstrap'))).toBe(false);
    // Mode should still be privileged
    expect(session.mode).toBe('privileged');
  });

  it('should reject other commands when reload pending', () => {
    let routerState = createInitialRouterState('R1', physicalAssignment, seed);
    routerState.running.hostname = 'TestRouter';

    let session = createTerminalSession('R1', routerState);
    session.mode = 'privileged';

    // 1. First call to reload
    let result = executeCliOption('R1', routerState, session, 'reload', physicalAssignment, null);
    routerState = result.newRouterState;
    session = result.newSession;

    expect(session.pendingConfirm).toBe('reload');

    // 2. Try to run another command (e.g., show-running-config)
    result = executeCliOption('R1', routerState, session, 'show-running-config', physicalAssignment, null);
    routerState = result.newRouterState;
    session = result.newSession;

    console.log('After other command during pending:');
    console.log('pendingConfirm:', session.pendingConfirm);
    console.log('output:', session.output);

    expect(session.pendingConfirm).toBe('reload'); // Still pending
    expect(session.output.some(l => l.includes('% Confirme o cancele la operación pendiente'))).toBe(true);
  });
});