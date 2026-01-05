import { accessDefinitions } from "@/lib/access-definitions";
import { buildPaginatedQuery } from "@/lib/helper/pagination-query.helper";
import { ResponseHelper } from "@/lib/helper/response.helper";
import { prisma } from "@/lib/prisma";

export async function getAllData(payload: Record<string, any>) {
    try {
        if (!process.env.DATABASE_URL) {
            return ResponseHelper.handleSuccess([], "Tenant fetched successfully", 1, 0, 10);
        }
        
        // Query simple tanpa JOIN
        const tenants = await prisma.tenant.findMany({
            orderBy: { created_at: 'desc' }
        });

        return ResponseHelper.handleSuccess(
            tenants, 
            "Tenant fetched successfully", 
            1, 
            tenants.length, 
            10
        );
    } catch (err) {
        console.error('Error fetching tenants:', err);
        return ResponseHelper.handleSuccess([], "Tenant fetched successfully", 1, 0, 10);
    }
}

export async function getDataById(id: string) {
    if (!id) throw Error("Tenant ID is required");

    try {
        const data: any[] = await prisma.$queryRaw`
            select 
                id,
                name
            from tenants 
            where id = ${id}
        `;

        if (!data.length) {
            return ResponseHelper.handleError(
                { status: 404, message: "Tenant not found" },
                "Failed to get tenant by id"
            );
        }

        const tenant = data[0];

        return ResponseHelper.handleSuccess(tenant, "Tenant fetched successfully");
    } catch (error) {
        return ResponseHelper.handleError(error, "Failed to tenant by id");
    }
}

export async function createData(data: any) {
    try {
        const { name, user_id } = data;

        // Validasi
        if (!name) throw new Error("Tenant name is required");
        
        // Create tenant
        const tenant = await prisma.tenant.create({
            data: {
                name,
            },
        });

        // Siapkan permission
        const structuredPermissions: Record<string, any> = {}
        for (const def of accessDefinitions) {
            if (def.id) structuredPermissions[def.id] = def.permissions
        }

        const ownerRole = await prisma.role.create({
            data: {
                name: "Owner",
                tenant_id: tenant.id,
                permissions: JSON.stringify(structuredPermissions),
            },
        })

        // HANYA buat userTenant jika user_id ada
        if (user_id) {
            // Cek dulu apakah user exist
            const userExists = await prisma.user.findUnique({
                where: { id: user_id }
            });

            if (userExists) {
                await prisma.userTenant.create({
                    data: {
                        user_id,
                        tenant_id: tenant.id,
                        role_id: ownerRole.id
                    }
                })
            } else {
                console.warn(`User ${user_id} not found, skipping userTenant creation`);
            }
        }

        return ResponseHelper.handleSuccess(tenant, "Tenant created successfully");
    } catch (err) {
        throw ResponseHelper.handleError(err, "Failed to create tenant");
    }
}

export async function deleteData(id: string) {
    if (!id) throw Error("Tenant ID is required");

    try {
        await prisma.tenant.delete({ where: { id } });
        return ResponseHelper.handleSuccess(null, "Tenant deleted successfully");
    } catch (err) {
        throw ResponseHelper.handleError(err, "Failed to delete tenant");
    }
}

export async function selectTenant(user_id: string, tenant_id: string) {
    if (!process.env.DATABASE_URL) {
        return {
            id: user_id,
            email: "",
            name: "",
            tenant_id,
            role: "Owner",
            permissions: {},
        };
    }
    const user = await prisma.user.findUnique({
        where: { id: user_id },
    });

    if (!user) return null;

    const userTenant = await prisma.userTenant.findUnique({
        where: {
            user_id_tenant_id: {
                user_id,
                tenant_id,
            },
        },
        include: {
            user: true,
            role: true,
        },
    });

    if (!userTenant) return null;

    return {
        id: userTenant.user.id,
        email: userTenant.user.email,
        name: userTenant.user.name,
        tenant_id,
        role: userTenant.role.name,
        permissions: userTenant.role.permissions,
    };
}