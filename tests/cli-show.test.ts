/**
 * Test show commands in CLI execution
 */
import { describe, it, expect } from 'vitest';
import { executeCliOption, createTerminalSession } from '@core/cli';
import { createInitialRouterState } from '@core/cliMenu';
import { createPhysicalAssignment } from '@core/scenario';
import type { RouterId } from '@core/types';

describe('CLI Show Commands', () => {
  const seed = 12345;
  const physicalAssignment = createPhysicalAssignment(seed);

  it('should show running-config in privileged mode', () => {
    const routerState = createInitialRouterState('R1', physicalAssignment, seed);
    // Set a custom hostname to verify it shows up
    routerState.running.hostname = 'TestRouter';
    routerState.running.interfaces = {
      'GigabitEthernet0/0': { ip: '192.168.10.1', mask: '255.255.255.0', shutdown: false },
      'GigabitEthernet0/1': { ip: '192.168.20.1', mask: '255.255.255.0', shutdown: false },
    };

    const session = createTerminalSession('R1', routerState);
    session.mode = 'privileged';

    // Execute show running-config
    const result = executeCliOption(
      'R1',
      routerState,
      session,
      'show-running-config',
      physicalAssignment,
      null
    );

    console.log('Output lines:', result.newSession.output);
    expect(result.newSession.output.length).toBeGreaterThan(2);
    // Should contain the command echo
    expect(result.newSession.output.some(l => l.includes('show running-config'))).toBe(true);
    // Should contain hostname
    expect(result.newSession.output.some(l => l.includes('TestRouter'))).toBe(true);
    // Should contain interface config
    expect(result.newSession.output.some(l => l.includes('interface GigabitEthernet0/0'))).toBe(true);
  });

  it('should show ip route in privileged mode', () => {
    const routerState = createInitialRouterState('R1', physicalAssignment, seed);
    routerState.running.hostname = 'TestRouter';
    routerState.running.interfaces = {
      'GigabitEthernet0/0': { ip: '192.168.10.1', mask: '255.255.255.0', shutdown: false },
      'GigabitEthernet0/1': { ip: '192.168.20.1', mask: '255.255.255.0', shutdown: false },
    };
    routerState.running.rip = { enabled: true, version: 1, networks: ['192.168.10.0', '192.168.20.0'] };

    const session = createTerminalSession('R1', routerState);
    session.mode = 'privileged';

    const result = executeCliOption(
      'R1',
      routerState,
      session,
      'show-ip-route',
      physicalAssignment,
      null
    );

    console.log('Output lines:', result.newSession.output);
    expect(result.newSession.output.length).toBeGreaterThan(2);
    // Should contain the command echo
    expect(result.newSession.output.some(l => l.includes('show ip route'))).toBe(true);
    // Should contain connected routes
    expect(result.newSession.output.some(l => l.includes('192.168.10.0'))).toBe(true);
    expect(result.newSession.output.some(l => l.includes('192.168.20.0'))).toBe(true);
  });

  it('should show ip interface brief in user mode', () => {
    const routerState = createInitialRouterState('R1', physicalAssignment, seed);
    routerState.running.hostname = 'TestRouter';
    routerState.running.interfaces = {
      'GigabitEthernet0/0': { ip: '192.168.10.1', mask: '255.255.255.0', shutdown: false },
      'GigabitEthernet0/1': { ip: '192.168.20.1', mask: '255.255.255.0', shutdown: true }, // shutdown
    };

    const session = createTerminalSession('R1', routerState);
    session.mode = 'user';

    const result = executeCliOption(
      'R1',
      routerState,
      session,
      'show-ip-interface-brief',
      physicalAssignment,
      null
    );

    console.log('Output lines:', result.newSession.output);
    expect(result.newSession.output.length).toBeGreaterThan(2);
    // Should contain the command echo
    expect(result.newSession.output.some(l => l.includes('show ip interface brief'))).toBe(true);
    // Should contain interface info
    expect(result.newSession.output.some(l => l.includes('GigabitEthernet0/0'))).toBe(true);
    expect(result.newSession.output.some(l => l.includes('administratively down'))).toBe(true);
  });

  it('should show startup-config when not present', () => {
    const routerState = createInitialRouterState('R1', physicalAssignment, seed);
    routerState.startup = null;

    const session = createTerminalSession('R1', routerState);
    session.mode = 'privileged';

    const result = executeCliOption(
      'R1',
      routerState,
      session,
      'show-startup-config',
      physicalAssignment,
      null
    );

    console.log('Output lines:', result.newSession.output);
    expect(result.newSession.output.length).toBeGreaterThan(2);
    expect(result.newSession.output.some(l => l.includes('startup-config is not present'))).toBe(true);
  });
});