/*
IPFS Adapter for Decentralized Storage

Stores encrypted fields on IPFS via Pinata pinning service.
Returns Content Identifiers (CIDs) for on-chain references.
*/

import { StorageAdapter } from './StorageAdapter';
import { EncryptedField } from '@vault/crypto';

export interface IPFSConfig {
  pinataApiKey: string;
  pinataSecretApiKey: string;
  gatewayUrl?: string; // Optional IPFS gateway URL
}

export class IPFSAdapter implements StorageAdapter {
  private pinataApiKey: string;
  private pinataSecretApiKey: string;
  private gatewayUrl: string;
  private cidMap: Map<string, string> = new Map(); // fieldId -> CID

  constructor(config: IPFSConfig) {
    this.pinataApiKey = config.pinataApiKey;
    this.pinataSecretApiKey = config.pinataSecretApiKey;
    this.gatewayUrl = config.gatewayUrl || 'https://gateway.pinata.cloud/ipfs/';
  }

  private async pinataRequest(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<Response> {
    const url = `https://api.pinata.cloud${endpoint}`;
    const headers = {
      'pinata_api_key': this.pinataApiKey,
      'pinata_secret_api_key': this.pinataSecretApiKey,
      ...options.headers
    };

    return fetch(url, {
      ...options,
      headers
    });
  }

  async put(field: EncryptedField): Promise<void> {
    // Convert field to JSON and create a File-like object
    const fieldJson = JSON.stringify(field);
    const blob = new Blob([fieldJson], { type: 'application/json' });
    const formData = new FormData();
    formData.append('file', blob, `${field.field_id}.json`);

    // Pin to IPFS
    const response = await this.pinataRequest('/pinning/pinFileToIPFS', {
      method: 'POST',
      body: formData
    });

    if (!response.ok) {
      throw new Error(`Failed to pin to IPFS: ${response.statusText}`);
    }

    const result = await response.json();
    const cid = result.IpfsHash;
    this.cidMap.set(field.field_id, cid);
  }

  async get(fieldId: string): Promise<EncryptedField | null> {
    const cid = this.cidMap.get(fieldId);
    if (!cid) {
      return null;
    }

    // Fetch from IPFS gateway
    const url = `${this.gatewayUrl}${cid}`;
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Failed to fetch from IPFS: ${response.statusText}`);
    }

    const field: EncryptedField = await response.json();
    return field;
  }

  async delete(fieldId: string): Promise<void> {
    const cid = this.cidMap.get(fieldId);
    if (!cid) {
      return;
    }

    // Unpin from Pinata
    await this.pinataRequest('/pinning/unpin', {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ ipfs_pin_hash: cid })
    });

    this.cidMap.delete(fieldId);
  }

  async list(): Promise<string[]> {
    return Array.from(this.cidMap.keys());
  }

  /**
   * Get the IPFS CID for a field
   * @param fieldId - The field ID
   * @returns The IPFS CID or null if not found
   */
  async getCID(fieldId: string): Promise<string | null> {
    return this.cidMap.get(fieldId) ?? null;
  }

  /**
   * Pin an existing CID (for syncing from other sources)
   * @param fieldId - The field ID
   * @param cid - The IPFS CID
   */
  async setCID(fieldId: string, cid: string): Promise<void> {
    this.cidMap.set(fieldId, cid);
  }
}

