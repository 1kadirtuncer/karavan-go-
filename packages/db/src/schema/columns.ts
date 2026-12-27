import { customType, timestamp, uuid } from "drizzle-orm/pg-core";

export const id = () => uuid("id").primaryKey().defaultRandom();

export const time = (name: string) => timestamp(name, { withTimezone: true });

export const timestamps = {
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** Başlangıç günü dahil, bitiş günü hariç tarih aralığı: [2027-06-01,2027-06-08) */
export const daterange = customType<{ data: string }>({ dataType: () => "daterange" });
