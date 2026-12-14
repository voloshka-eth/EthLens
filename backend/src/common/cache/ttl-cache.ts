import {Logger} from "@nestjs/common";

interface CacheEntry<T> {
    value : T,
    expiresAt : number,
}

export class TtlCache<T> {
    private readonly logger = new Logger("TtlCache");
    private readonly entries = new Map<string, CacheEntry<T>>();
    
    constructor(private readonly ttlMs : number, private readonly maxEntries : number){}

    get(key : string): T | undefined {
        const entry = this.entries.get(key);
        if(!entry){return undefined;}
        if(Date.now() >= entry.expiresAt){this.entries.delete(key); return undefined;}
        return entry.value;
    }

    set(key : string, value : T): void{
        this.entries.delete(key);
        if(this.entries.size >= this.maxEntries){
            const oldestKey = this.entries.keys().next().value;
            if(oldestKey !== undefined){this.entries.delete(oldestKey);};}
            
        this.entries.set(key, {value, expiresAt : Date.now() + this.ttlMs})    
    }

    //Request deduplication fix
    private readonly inFlight = new Map<string, Promise<T>>();

    async getOrLoad(key: string, loader: () => Promise<T>): Promise<T> {
    const cached = this.get(key);
    if (cached !== undefined){this.logger.debug('CACHE HIT'); return cached;}

    const pending = this.inFlight.get(key);

    if (pending){this.logger.debug('CACHE JOIN'); return pending;}
    this.logger.debug('CACHE MISS');

    const request = Promise.resolve().then(loader).then(value => {this.set(key, value); return value;}).finally(() => {this.inFlight.delete(key);});
    
    this.inFlight.set(key, request);
    return request;
    }
    
}