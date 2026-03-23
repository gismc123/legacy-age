import { ApiError, NetworkError, ServerError } from './types/errors';
import type {
  BattleListResponse,
  BattleReport,
  BuildingInfo,
  CancelResult,
  CellDetail,
  CityDetail,
  CityListItem,
  CityQueue,
  MapSearchResult,
  MarchDetail,
  PlayerMe,
  QueueItem,
  ResearchLevelItem,
  ResourcesResponse,
  TokenPair,
} from './types/api';

// ---------------------------------------------------------------------------
// Internal envelope shape — never exposed to callers
// ---------------------------------------------------------------------------

interface Envelope<T> {
  ok: boolean;
  data: T;
  meta: { tick: number; ts: string };
}

// ---------------------------------------------------------------------------
// ApiClient
// ---------------------------------------------------------------------------

export class ApiClient {
  private readonly baseUrl: string;
  private readonly tokenProvider: () => Promise<string | null>;

  constructor(baseUrl: string, tokenProvider: () => Promise<string | null>) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.tokenProvider = tokenProvider;
  }

  // -------------------------------------------------------------------------
  // Core request method
  // -------------------------------------------------------------------------

  private async request<T>(
    method: 'GET' | 'POST' | 'DELETE' | 'PATCH',
    path: string,
    body?: object,
    extraHeaders?: Record<string, string>,
  ): Promise<T> {
    const token = await this.tokenProvider();

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...extraHeaders,
    };

    if (token !== null) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    let response: Response;

    try {
      response = await fetch(this.baseUrl + path, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      throw new NetworkError(err instanceof Error ? err : new Error(String(err)));
    }

    if (response.status === 401) {
      const rfc = await this.safeJson(response);
      throw new ApiError(
        401,
        rfc?.type ?? 'about:blank',
        rfc?.title ?? 'Unauthorized',
        rfc?.detail ?? 'Authentication required',
      );
    }

    if (response.status >= 400 && response.status < 500) {
      const rfc = await this.safeJson(response);
      throw new ApiError(
        response.status,
        rfc?.type ?? 'about:blank',
        rfc?.title ?? response.statusText,
        rfc?.detail ?? '',
      );
    }

    if (response.status >= 500) {
      throw new ServerError(response.status, response.statusText);
    }

    const envelope = (await response.json()) as Envelope<T>;
    return envelope.data;
  }

  private async safeJson(response: Response): Promise<Record<string, string> | null> {
    try {
      return (await response.json()) as Record<string, string>;
    } catch {
      return null;
    }
  }

  // -------------------------------------------------------------------------
  // Auth
  // -------------------------------------------------------------------------

  login(username: string, password: string): Promise<TokenPair> {
    return this.request<TokenPair>('POST', '/v1/auth/login', { username, password });
  }

  refresh(refreshToken: string): Promise<TokenPair> {
    return this.request<TokenPair>('POST', '/v1/auth/refresh', { refreshToken });
  }

  async logout(refreshToken: string): Promise<void> {
    await this.request<null>('POST', '/v1/auth/logout', { refreshToken });
  }

  // -------------------------------------------------------------------------
  // Players / Cities
  // -------------------------------------------------------------------------

  getMe(): Promise<PlayerMe> {
    return this.request<PlayerMe>('GET', '/v1/players/me');
  }

  getCities(): Promise<CityListItem[]> {
    return this.request<CityListItem[]>('GET', '/v1/cities');
  }

  getCity(cityId: string): Promise<CityDetail> {
    return this.request<CityDetail>('GET', `/v1/cities/${cityId}`);
  }

  getResources(cityId: string): Promise<ResourcesResponse> {
    return this.request<ResourcesResponse>('GET', `/v1/cities/${cityId}/resources`);
  }

  // -------------------------------------------------------------------------
  // Queues
  // -------------------------------------------------------------------------

  getQueue(cityId: string): Promise<CityQueue> {
    return this.request<CityQueue>('GET', `/v1/cities/${cityId}/queue`);
  }

  enqueueBuild(cityId: string, buildingTypeSlug: string): Promise<QueueItem> {
    return this.request<QueueItem>('POST', `/v1/cities/${cityId}/build`, {
      buildingTypeSlug,
    });
  }

  cancelBuild(cityId: string, queueId: string): Promise<CancelResult> {
    return this.request<CancelResult>('DELETE', `/v1/cities/${cityId}/build/${queueId}`);
  }

  enqueueResearch(cityId: string, researchTypeSlug: string): Promise<QueueItem> {
    return this.request<QueueItem>('POST', `/v1/cities/${cityId}/research`, {
      researchTypeSlug,
    });
  }

  cancelResearch(cityId: string, queueId: string): Promise<CancelResult> {
    return this.request<CancelResult>('DELETE', `/v1/cities/${cityId}/research/${queueId}`);
  }

  getResearchLevels(): Promise<ResearchLevelItem[]> {
    return this.request<ResearchLevelItem[]>('GET', '/v1/players/me/research');
  }

  getBuildings(cityId: string): Promise<BuildingInfo[]> {
    return this.request<BuildingInfo[]>('GET', `/v1/cities/${cityId}/buildings`);
  }

  // -------------------------------------------------------------------------
  // Map
  // -------------------------------------------------------------------------

  getMapView(x1: number, y1: number, x2: number, y2: number): Promise<CellDetail[]> {
    return this.request<CellDetail[]>('GET', `/v1/map/view?x1=${x1}&y1=${y1}&x2=${x2}&y2=${y2}`);
  }

  getCell(x: number, y: number): Promise<CellDetail> {
    return this.request<CellDetail>('GET', `/v1/map/cell/${x}/${y}`);
  }

  searchMap(cx: number, cy: number, terrain?: string): Promise<MapSearchResult> {
    const terrainParam = terrain !== undefined ? `&terrain=${encodeURIComponent(terrain)}` : '';
    return this.request<MapSearchResult>('GET', `/v1/map/search?cx=${cx}&cy=${cy}${terrainParam}`);
  }

  // -------------------------------------------------------------------------
  // Military
  // -------------------------------------------------------------------------

  getArmy(cityId: string): Promise<Record<string, number>> {
    return this.request<Record<string, number>>('GET', `/v1/cities/${cityId}/army`);
  }

  sendMarch(
    cityId: string,
    targetX: number,
    targetY: number,
    units: Record<string, number>,
    autoRetreat: boolean,
  ): Promise<MarchDetail> {
    return this.request<MarchDetail>('POST', `/v1/cities/${cityId}/march`, {
      targetX,
      targetY,
      units,
      autoRetreat,
    });
  }

  getMarches(cityId: string): Promise<MarchDetail[]> {
    return this.request<MarchDetail[]>('GET', `/v1/cities/${cityId}/marches`);
  }

  getMarch(marchId: string): Promise<MarchDetail> {
    return this.request<MarchDetail>('GET', `/v1/marches/${marchId}`);
  }

  // -------------------------------------------------------------------------
  // Battles
  // -------------------------------------------------------------------------

  getBattle(battleId: string): Promise<BattleReport> {
    return this.request<BattleReport>('GET', `/v1/battles/${battleId}`);
  }

  getCityBattles(
    cityId: string,
    params?: { page?: number; limit?: number; outcome?: string },
  ): Promise<BattleListResponse> {
    const qs = new URLSearchParams();
    if (params?.page !== undefined) qs.set('page', String(params.page));
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    if (params?.outcome !== undefined) qs.set('outcome', params.outcome);
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return this.request<BattleListResponse>('GET', `/v1/cities/${cityId}/battles${query}`);
  }
}
